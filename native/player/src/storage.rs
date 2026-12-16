//! One file per game. Script keys never become file names.
//!
//! set() commits to the in-memory map and queues a complete snapshot. Only
//! the writer touches the disk after startup. Dropping the player drains
//! the final snapshot and joins its writer, including on normal error exits.
use directories::ProjectDirs;
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Condvar, Mutex},
    thread::{self, JoinHandle},
};

const LIMIT: usize = 4 * 1024 * 1024;

#[derive(Default)]
pub struct Storage {
    values: BTreeMap<String, String>,
    backend: Backend,
}

#[derive(Default)]
enum Backend {
    #[default]
    Memory,
    Disk(Writer),
    Unavailable(io::ErrorKind),
}

fn save_path(id: &str) -> Option<PathBuf> {
    // The package loader already validates IDs. Keep the filesystem boundary
    // independent of the caller and never let an ID add a path component.
    if id.is_empty()
        || !id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
    {
        return None;
    }
    #[cfg(target_os = "macos")]
    let dirs = ProjectDirs::from("games", "hermatic", id)?;
    // ProjectDirs::from drops the organization on Linux.
    #[cfg(not(target_os = "macos"))]
    let dirs = ProjectDirs::from_path(PathBuf::from("Hermatic").join(id))?;
    Some(dirs.data_local_dir().join("saves.json"))
}

impl Storage {
    pub fn open(id: &str) -> Self {
        Self::load(save_path(id))
    }

    fn load(path: Option<PathBuf>) -> Self {
        let mut store = Self::default();
        let opened = (|| -> io::Result<Writer> {
            let path = path.ok_or(io::ErrorKind::NotFound)?;
            let mut previous = read(&path)?;
            if let Some(bytes) = &previous {
                match serde_json::from_slice(bytes) {
                    Ok(values) => store.values = values,
                    Err(_) => {
                        set_aside(&path)?;
                        eprintln!("Native save was damaged. Kept a copy and started a new one");
                        previous = None;
                    }
                }
            }
            Writer::spawn(move |data| {
                persist(&path, previous.as_deref(), &data)?;
                previous = Some(data);
                Ok(())
            })
        })();
        store.backend = match opened {
            Ok(writer) => Backend::Disk(writer),
            Err(error) => {
                // Loading an empty map after a read error must never allow
                // the next checkpoint to replace the original file.
                eprintln!("Native save unavailable ({})", error.kind());
                Backend::Unavailable(error.kind())
            }
        };
        store
    }

    pub fn get(&self, key: &str) -> Option<String> {
        self.values.get(key).cloned()
    }

    pub fn set(&mut self, key: String, value: Option<String>) -> io::Result<()> {
        if let Backend::Unavailable(kind) = &self.backend {
            return Err((*kind).into());
        }
        if key.len() > LIMIT || value.as_ref().is_some_and(|v| v.len() > LIMIT) {
            return Err(io::Error::other("Save quota exceeded"));
        }
        let mut updated = self.values.clone();
        match value {
            Some(s) => updated.insert(key, s),
            None => updated.remove(&key),
        };
        let data = serde_json::to_vec(&updated)?;
        if data.len() > LIMIT {
            return Err(io::Error::other("Save quota exceeded"));
        }
        if let Backend::Disk(writer) = &self.backend {
            writer.submit(data)?;
        }
        self.values = updated;
        Ok(())
    }
}

fn read(path: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
        Ok(meta) if !meta.is_file() || meta.len() > LIMIT as u64 => {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(_) => {}
    }
    let mut data = Vec::new();
    fs::File::open(path)?
        .take(LIMIT as u64 + 1)
        .read_to_end(&mut data)?;
    if data.len() > LIMIT {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Some(data))
}

/// Keep a damaged document beside the save so play continues with working
/// storage. An earlier copy is never replaced.
fn set_aside(path: &Path) -> io::Result<()> {
    fs::hard_link(path, path.with_extension("damaged.json"))?;
    fs::remove_file(path)
}

fn persist(path: &Path, previous: Option<&[u8]>, data: &[u8]) -> io::Result<()> {
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    file.write_all(data)?;
    file.as_file().sync_all()?;
    if previous.is_none() {
        file.persist_noclobber(path)?;
    } else {
        // Catch a replaced or damaged file before the atomic rename.
        if read(path)?.as_deref() != previous {
            return Err(io::Error::other("Save changed outside the game"));
        }
        file.persist(path)?;
    }
    Ok(())
}

#[derive(Default)]
struct Queue {
    latest: Option<Vec<u8>>,
    failure: Option<io::ErrorKind>,
    closing: bool,
}

struct Writer {
    shared: Arc<(Mutex<Queue>, Condvar)>,
    worker: Option<JoinHandle<()>>,
}

impl Writer {
    fn spawn(
        mut write: impl FnMut(Vec<u8>) -> io::Result<()> + Send + 'static,
    ) -> io::Result<Self> {
        let shared = Arc::new((Mutex::new(Queue::default()), Condvar::new()));
        let mailbox = shared.clone();
        let worker = thread::Builder::new()
            .name("hermatic-save".into())
            .spawn(move || {
                let (lock, ready) = &*mailbox;
                loop {
                    let data = {
                        let queue = lock.lock().unwrap();
                        let mut queue = ready
                            .wait_while(queue, |q| !q.closing && q.latest.is_none())
                            .unwrap();
                        let Some(data) = queue.latest.take() else {
                            break;
                        };
                        data
                    };
                    // Never hold the queue lock during serialization or filesystem
                    // work. One snapshot can be in flight and one can be pending.
                    let failure = write(data).err().map(|e| e.kind());
                    if let Some(kind) = failure {
                        eprintln!("Native save write failed ({kind})");
                    }
                    lock.lock().unwrap().failure = failure;
                }
            })?;
        Ok(Self {
            shared,
            worker: Some(worker),
        })
    }

    fn submit(&self, data: Vec<u8>) -> io::Result<()> {
        let (lock, ready) = &*self.shared;
        let mut queue = lock
            .lock()
            .map_err(|_| io::Error::other("Save writer stopped"))?;
        if self.worker.as_ref().is_none_or(JoinHandle::is_finished) {
            return Err(io::Error::other("Save writer stopped"));
        }
        // A write can fail after set() returned. Notify the next caller once,
        // retaining the last accepted in-memory snapshot for a later retry.
        if let Some(kind) = queue.failure.take() {
            return Err(io::Error::new(kind, "Previous save write failed"));
        }
        queue.latest = Some(data);
        ready.notify_one();
        Ok(())
    }
}

impl Drop for Writer {
    fn drop(&mut self) {
        let (lock, ready) = &*self.shared;
        lock.lock().unwrap_or_else(|e| e.into_inner()).closing = true;
        ready.notify_one();
        if let Some(worker) = self.worker.take() {
            if worker.join().is_err() {
                eprintln!("Native save writer stopped unexpectedly");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn game_ids_are_namespaced_by_platform() {
        for id in ["", ".", "..", "a/b", "/other", "c:\\other"] {
            assert!(save_path(id).is_none());
        }
        let path = save_path("world-404").unwrap();
        #[cfg(target_os = "linux")]
        assert!(path.ends_with("Hermatic/world-404/saves.json"));
        #[cfg(target_os = "macos")]
        assert!(path.ends_with("games.hermatic.world-404/saves.json"));
        #[cfg(target_os = "windows")]
        assert!(path.ends_with("Hermatic/world-404/data/saves.json"));
        assert_ne!(Some(path), save_path("world-405"));
    }

    #[test]
    fn replacement_quota_and_shutdown_are_atomic() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("save.json");
        fs::write(&path, r#"{"old":"value"}"#)?;
        let mut store = Storage::load(Some(path.clone()));
        assert_eq!(store.get("old").as_deref(), Some("value"));
        store.set("old".into(), None)?;
        store.set("../outside".into(), Some("first".into()))?;
        store.set("../outside".into(), Some("second".into()))?;
        assert!(store
            .set("../outside".into(), Some("a".repeat(LIMIT)))
            .is_err());
        assert_eq!(store.get("../outside").as_deref(), Some("second"));
        drop(store);
        assert_eq!(fs::read_to_string(&path)?, r#"{"../outside":"second"}"#);
        assert_eq!(fs::read_dir(dir.path())?.count(), 1);
        Ok(())
    }

    #[test]
    fn first_save_is_readable_when_the_player_exits_immediately() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("profile/saves.json");
        let mut store = Storage::load(Some(path.clone()));
        store.set("camp".into(), Some("7".into()))?;
        drop(store);
        let reopened = Storage::load(Some(path));
        assert_eq!(reopened.get("camp").as_deref(), Some("7"));
        Ok(())
    }

    #[test]
    fn unavailable_and_damaged_saves_are_not_replaced() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("save.json");
        let copy = dir.path().join("save.damaged.json");
        // A damaged document moves aside once and play continues with a new save.
        fs::write(&path, "{broken")?;
        let mut store = Storage::load(Some(path.clone()));
        assert_eq!(store.get("slot"), None);
        store.set("slot".into(), Some("new".into()))?;
        drop(store);
        assert_eq!(fs::read_to_string(&copy)?, "{broken");
        assert_eq!(fs::read_to_string(&path)?, r#"{"slot":"new"}"#);
        // Neither an earlier copy nor an oversized file is ever replaced.
        for data in [b"{again".to_vec(), vec![b' '; LIMIT + 1]] {
            fs::write(&path, &data)?;
            let mut store = Storage::load(Some(path.clone()));
            assert!(store.set("slot".into(), Some("new".into())).is_err());
            assert_eq!(store.get("slot"), None);
            drop(store);
            assert_eq!(fs::read(&path)?, data);
            assert_eq!(fs::read_to_string(&copy)?, "{broken");
        }
        assert!(Storage::load(None).set("slot".into(), None).is_err());
        // A headless replay deliberately has only an in-memory save.
        let mut replay = Storage::default();
        replay.set("slot".into(), Some("new".into()))?;
        assert_eq!(replay.get("slot").as_deref(), Some("new"));
        Ok(())
    }

    #[test]
    fn changed_save_is_preserved_before_publication() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("save.json");
        fs::write(&path, "{}")?;
        let mut store = Storage::load(Some(path.clone()));
        fs::write(&path, "other copy")?;
        store.set("camp".into(), Some("new".into()))?;
        drop(store);
        assert_eq!(fs::read_to_string(&path)?, "other copy");
        assert_eq!(fs::read_dir(dir.path())?.count(), 1);
        Ok(())
    }

    #[test]
    fn blocked_writer_coalesces_and_surfaces_errors_without_a_timer() -> io::Result<()> {
        // Park the first write until every replacement has been submitted.
        // The second write begins only after the first error is recorded.
        let (started, events) = mpsc::channel();
        let (finish, replies) = mpsc::channel();
        let writer = Writer::spawn(move |data| {
            started.send(data).unwrap();
            replies
                .recv()
                .unwrap_or(Err(io::ErrorKind::BrokenPipe.into()))
        })?;
        let mut store = Storage {
            backend: Backend::Disk(writer),
            ..Storage::default()
        };
        // On an early test failure close the channel before joining the writer.
        let finish = finish;
        store.set("key".into(), Some("0".into()))?;
        assert_eq!(events.recv().unwrap(), br#"{"key":"0"}"#);
        for i in 1..=100 {
            store.set("key".into(), Some(i.to_string()))?;
        }
        finish
            .send(Err(io::ErrorKind::PermissionDenied.into()))
            .unwrap();
        let next = events.recv().unwrap();
        let failure = store.set("key".into(), Some("101".into()));
        let after_failure = store.get("key");
        let retry = store.set("key".into(), Some("102".into()));
        finish.send(Ok(())).unwrap();
        finish.send(Ok(())).unwrap();
        drop(finish);
        drop(store);
        assert_eq!(next, br#"{"key":"100"}"#);
        assert_eq!(failure.unwrap_err().kind(), io::ErrorKind::PermissionDenied);
        assert_eq!(after_failure.as_deref(), Some("100"));
        retry?;
        assert_eq!(
            events.into_iter().collect::<Vec<_>>(),
            [br#"{"key":"102"}"#]
        );
        Ok(())
    }
}
