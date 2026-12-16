use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex as StdMutex};

use axum::body::Body;
use bytes::Bytes;
use chrono::{NaiveDate, Utc};
use tokio::sync::{mpsc, Mutex as AsyncMutex};
use tokio_stream::wrappers::ReceiverStream;

use crate::error::{AppError, AppResult};

const MAX_FRAME_COMPRESSED_BYTES: usize = 16 * 1024 * 1024;
const MAX_FRAME_DECOMPRESSED_BYTES: usize = 32 * 1024 * 1024;

/// Frame-prefixed Zstandard chunk storage.
/// Each appended frame is written as `[u32 LE compressed_len][zstd-compressed NDJSON bytes]`,
/// allowing O(1) append ingestion and low-RAM sequential streaming decompression on playback.
pub struct ReplayStorage {
    base_dir: PathBuf,
    zstd_level: i32,
    session_locks: StdMutex<HashMap<String, Arc<AsyncMutex<()>>>>,
}

impl ReplayStorage {
    pub fn new(base_dir: PathBuf, zstd_level: i32) -> AppResult<Self> {
        fs::create_dir_all(&base_dir)?;
        Ok(Self {
            base_dir,
            zstd_level,
            session_locks: StdMutex::new(HashMap::new()),
        })
    }

    fn lock_for_session(&self, session_id: &str) -> Arc<AsyncMutex<()>> {
        let mut map = self.session_locks.lock().expect("session lock mutex poisoned");
        if map.len() > 4096 {
            map.retain(|_, v| Arc::strong_count(v) > 1);
        }
        map.entry(session_id.to_string())
            .or_insert_with(|| Arc::new(AsyncMutex::new(())))
            .clone()
    }

    pub fn build_relative_path(date_bucket: &str, project_id: &str, session_id: &str) -> AppResult<String> {
        validate_segment(date_bucket)?;
        validate_segment(project_id)?;
        validate_segment(session_id)?;
        Ok(format!("{date_bucket}/{project_id}/{session_id}.rrz"))
    }

    pub fn resolve_safe_path(&self, relative_path: &str) -> AppResult<PathBuf> {
        let rel = Path::new(relative_path);
        if rel.is_absolute() {
            return Err(AppError::BadRequest("Invalid blob path".to_string()));
        }
        for comp in rel.components() {
            if !matches!(comp, Component::Normal(_)) {
                return Err(AppError::BadRequest("Invalid blob path component".to_string()));
            }
        }
        Ok(self.base_dir.join(rel))
    }

    pub async fn append_ndjson_frame(
        &self,
        session_id: &str,
        relative_path: &str,
        ndjson_payload: Vec<u8>,
    ) -> AppResult<u64> {
        if ndjson_payload.is_empty() {
            return Ok(0);
        }
        let abs_path = self.resolve_safe_path(relative_path)?;
        let zstd_level = self.zstd_level;
        let lock = self.lock_for_session(session_id);
        let _guard = lock.lock().await;

        let written = tokio::task::spawn_blocking(move || -> std::io::Result<u64> {
            if let Some(parent) = abs_path.parent() {
                fs::create_dir_all(parent)?;
            }
            let compressed = zstd::bulk::compress(&ndjson_payload, zstd_level)?;
            let frame_len = u32::try_from(compressed.len()).map_err(|_| {
                std::io::Error::new(std::io::ErrorKind::InvalidData, "compressed frame exceeds u32")
            })?;

            let mut file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&abs_path)?;
            file.write_all(&frame_len.to_le_bytes())?;
            file.write_all(&compressed)?;
            Ok((4 + compressed.len()) as u64)
        })
        .await
        .map_err(|e| AppError::Internal(format!("storage worker join error: {e}")))??;

        Ok(written)
    }

    /// Streams decompressed events frame-by-frame without buffering the entire replay in RAM.
    /// When `as_ndjson` is false, streams a valid JSON array `[obj1,obj2,...]`.
    pub fn stream_events(&self, relative_path: &str, as_ndjson: bool) -> AppResult<Body> {
        let abs_path = self.resolve_safe_path(relative_path)?;
        if !abs_path.exists() {
            return Err(AppError::NotFound("Replay recording blob not found".to_string()));
        }

        let (tx, rx) = mpsc::channel::<Result<Bytes, std::io::Error>>(8);

        tokio::task::spawn_blocking(move || {
            if let Err(err) = stream_file_frames(&abs_path, as_ndjson, &tx) {
                let _ = tx.blocking_send(Err(err));
            }
        });

        Ok(Body::from_stream(ReceiverStream::new(rx)))
    }

    pub async fn delete_blob(&self, relative_path: &str) -> AppResult<()> {
        let abs_path = self.resolve_safe_path(relative_path)?;
        tokio::task::spawn_blocking(move || {
            if abs_path.exists() {
                let _ = fs::remove_file(&abs_path);
            }
        })
        .await
        .map_err(|e| AppError::Internal(format!("delete worker join error: {e}")))?;
        Ok(())
    }

    /// Removes empty project/date directories and any stale date buckets older than `retention_days`.
    pub async fn prune_old_date_dirs(&self, retention_days: i64) -> AppResult<usize> {
        let base_dir = self.base_dir.clone();
        let cutoff = Utc::now().date_naive() - chrono::Duration::days(retention_days);

        let removed = tokio::task::spawn_blocking(move || -> std::io::Result<usize> {
            let mut count = 0usize;
            if !base_dir.exists() {
                return Ok(0);
            }
            for entry in fs::read_dir(&base_dir)? {
                let entry = entry?;
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if let Ok(bucket_date) = NaiveDate::parse_from_str(name, "%Y-%m-%d") {
                    if bucket_date < cutoff {
                        fs::remove_dir_all(&path)?;
                        count += 1;
                        continue;
                    }
                }
                // Prune empty project subdirectories inside active date buckets.
                if let Ok(sub_entries) = fs::read_dir(&path) {
                    let mut remaining = 0usize;
                    for sub in sub_entries.flatten() {
                        let sub_path = sub.path();
                        if sub_path.is_dir()
                            && fs::read_dir(&sub_path).map(|mut r| r.next().is_none()).unwrap_or(false)
                        {
                            let _ = fs::remove_dir(&sub_path);
                        } else {
                            remaining += 1;
                        }
                    }
                    if remaining == 0 {
                        let _ = fs::remove_dir(&path);
                    }
                }
            }
            Ok(count)
        })
        .await
        .map_err(|e| AppError::Internal(format!("prune worker join error: {e}")))??;

        Ok(removed)
    }
}

fn validate_segment(seg: &str) -> AppResult<()> {
    if seg.is_empty()
        || seg.len() > 64
        || !seg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::BadRequest("Invalid storage identifier".to_string()));
    }
    Ok(())
}

fn stream_file_frames(
    path: &Path,
    as_ndjson: bool,
    tx: &mpsc::Sender<Result<Bytes, std::io::Error>>,
) -> std::io::Result<()> {
    let file = File::open(path)?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut len_buf = [0u8; 4];
    let mut comp_buf: Vec<u8> = Vec::new();
    let mut emitted_any = false;

    if !as_ndjson && tx.blocking_send(Ok(Bytes::from_static(b"["))).is_err() {
        return Ok(());
    }

    loop {
        match reader.read_exact(&mut len_buf) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e),
        }

        let frame_len = u32::from_le_bytes(len_buf) as usize;
        if frame_len == 0 || frame_len > MAX_FRAME_COMPRESSED_BYTES {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "corrupted replay frame length",
            ));
        }

        comp_buf.resize(frame_len, 0);
        reader.read_exact(&mut comp_buf)?;

        let decompressed =
            zstd::bulk::decompress(&comp_buf, MAX_FRAME_DECOMPRESSED_BYTES)?;

        if as_ndjson {
            if tx.blocking_send(Ok(Bytes::from(decompressed))).is_err() {
                return Ok(());
            }
        } else {
            let mut chunk = Vec::with_capacity(decompressed.len() + 16);
            for line in decompressed.split(|&b| b == b'\n') {
                if line.is_empty() {
                    continue;
                }
                if emitted_any {
                    chunk.push(b',');
                }
                chunk.extend_from_slice(line);
                emitted_any = true;
            }
            if !chunk.is_empty() && tx.blocking_send(Ok(Bytes::from(chunk))).is_err() {
                return Ok(());
            }
        }
    }

    if !as_ndjson {
        let _ = tx.blocking_send(Ok(Bytes::from_static(b"]")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::StreamExt;
    use serde_json::Value;

    #[tokio::test]
    async fn append_and_stream_multiple_zstd_frames() {
        let dir = std::env::temp_dir().join(format!("replay_storage_test_{}", uuid::Uuid::new_v4()));
        let storage = ReplayStorage::new(dir.clone(), 3).expect("storage init");
        let rel = ReplayStorage::build_relative_path("2026-12-12", "proj-1", "sess-1").expect("rel");

        let frame1 = b"{\"channel\":\"rrweb\",\"ts\":1,\"data\":{\"a\":1}}\n{\"channel\":\"console\",\"ts\":2,\"data\":{\"level\":\"log\"}}\n".to_vec();
        let frame2 = b"{\"channel\":\"network\",\"ts\":3,\"data\":{\"status\":500}}\n".to_vec();

        let b1 = storage.append_ndjson_frame("sess-1", &rel, frame1).await.expect("append 1");
        let b2 = storage.append_ndjson_frame("sess-1", &rel, frame2).await.expect("append 2");
        assert!(b1 > 4 && b2 > 4);

        let body = storage.stream_events(&rel, false).expect("stream json");
        let mut data_stream = body.into_data_stream();
        let mut collected = Vec::new();
        while let Some(chunk) = data_stream.next().await {
            collected.extend_from_slice(&chunk.expect("chunk"));
        }

        let parsed: Vec<Value> = serde_json::from_slice(&collected).expect("valid json array");
        assert_eq!(parsed.len(), 3);
        assert_eq!(parsed[0]["channel"], "rrweb");
        assert_eq!(parsed[1]["channel"], "console");
        assert_eq!(parsed[2]["data"]["status"], 500);

        assert!(storage.resolve_safe_path("../etc/passwd").is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
