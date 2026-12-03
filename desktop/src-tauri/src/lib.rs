// SINO Edge desktop shell.
//
// On launch it starts the Python backend (FastAPI over sino_edge/), waits for its
// "SINO_BACKEND_READY {port, token}" line, and gives port + token to the interface.
// On exit it closes the backend's stdin (the backend then stops by itself) and
// kills it if it is still running after 3 seconds. If this app crashes, the pipe
// closes too, so the backend never stays behind.

use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

#[derive(Clone, Serialize, Default)]
#[serde(tag = "status", rename_all = "lowercase")]
enum BackendStatus {
    #[default]
    Starting,
    Ready { port: u16, token: String },
    Error { message: String },
}

#[derive(Deserialize)]
struct ReadyLine {
    port: u16,
    token: String,
}

#[derive(Default)]
struct Backend {
    child: Mutex<Option<Child>>,
    status: Mutex<BackendStatus>,
    stopping: Mutex<bool>,
}

/// The interface asks this once at start; later changes arrive as "backend-status" events.
#[tauri::command]
fn backend_status(state: State<Backend>) -> BackendStatus {
    state.status.lock().unwrap().clone()
}

fn set_status(app: &AppHandle, status: BackendStatus) {
    *app.state::<Backend>().status.lock().unwrap() = status.clone();
    let _ = app.emit("backend-status", status);
}

/// Development: run `python -m backend` from the project's .venv.
/// Installed app: run the packaged engine shipped inside the app (packaging/build_backend.py).
fn backend_command(app: &AppHandle) -> Result<Command, String> {
    if cfg!(debug_assertions) {
        // desktop/src-tauri -> project root
        let root: PathBuf = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
        let python = if cfg!(windows) {
            root.join(".venv/Scripts/python.exe")
        } else {
            root.join(".venv/bin/python")
        };
        if !python.exists() {
            return Err(format!("Python not found at {}", python.display()));
        }
        // Models live in the per-user folder, like the installed app. In development a
        // "download" takes them from the project's models/ folder (a hard link: instant,
        // no extra space, and deleting it in the app never touches the project files).
        let models = root.join("models").canonicalize().map_err(|e| format!("models/ folder: {e}"))?;
        let mut cmd = Command::new(python);
        cmd.current_dir(&root)
            .args(["-m", "backend", "--port", "0", "--watch-stdin", "--model-source"])
            .arg(format!("file://{}", models.display()));
        Ok(cmd)
    } else {
        let dir = app.path().resource_dir().map_err(|e| format!("App folder not found: {e}"))?.join("sino-backend");
        let exe = dir.join(if cfg!(windows) { "sino-backend.exe" } else { "sino-backend" });
        if !exe.exists() {
            return Err(format!("AI engine missing at {}. Please reinstall SINO Edge.", exe.display()));
        }
        // Models are downloaded from Hugging Face (backend/paths.py MODEL_SOURCE).
        let mut cmd = Command::new(exe);
        cmd.current_dir(&dir).args(["--port", "0", "--watch-stdin"]);
        Ok(cmd)
    }
}

/// Where the engine's messages go: the terminal in development, a log file once installed
/// (macOS: ~/Library/Logs/com.sinoedge.desktop/backend.log, Windows: %LOCALAPPDATA%\com.sinoedge.desktop\logs).
fn backend_stderr(app: &AppHandle) -> Stdio {
    if cfg!(debug_assertions) {
        return Stdio::inherit();
    }
    app.path()
        .app_log_dir()
        .ok()
        .and_then(|dir| std::fs::create_dir_all(&dir).ok().map(|_| dir.join("backend.log")))
        .and_then(|path| std::fs::File::create(path).ok())
        .map(Stdio::from)
        .unwrap_or_else(Stdio::null)
}

fn start_backend(app: AppHandle) {
    let mut cmd = match backend_command(&app) {
        Ok(c) => c,
        Err(message) => return set_status(&app, BackendStatus::Error { message }),
    };
    // stdin: kept open as a "lifeline"; stdout: the ready line; stderr: terminal or log file.
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(backend_stderr(&app));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no black console window
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return set_status(&app, BackendStatus::Error { message: format!("Could not start the AI engine: {e}") })
        }
    };
    let stdout = child.stdout.take().expect("stdout is piped");
    *app.state::<Backend>().child.lock().unwrap() = Some(child);

    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        if let Some(json) = line.strip_prefix("SINO_BACKEND_READY ") {
            match serde_json::from_str::<ReadyLine>(json) {
                Ok(r) => set_status(&app, BackendStatus::Ready { port: r.port, token: r.token }),
                Err(e) => set_status(&app, BackendStatus::Error { message: format!("Bad ready line: {e}") }),
            }
        } else {
            println!("[backend] {line}");
        }
    }

    // stdout closed = the backend process ended.
    if !*app.state::<Backend>().stopping.lock().unwrap() {
        set_status(&app, BackendStatus::Error { message: "The AI engine stopped unexpectedly.".into() });
    }
}

fn stop_backend(app: &AppHandle) {
    let state = app.state::<Backend>();
    *state.stopping.lock().unwrap() = true;
    let Some(mut child) = state.child.lock().unwrap().take() else { return };
    drop(child.stdin.take()); // close the pipe: the backend shuts down cleanly
    let deadline = Instant::now() + Duration::from_secs(3);
    while Instant::now() < deadline {
        if let Ok(Some(_)) = child.try_wait() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(Backend::default())
        .invoke_handler(tauri::generate_handler![backend_status])
        .setup(|app| {
            let handle = app.handle().clone();
            std::thread::spawn(move || start_backend(handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_backend(app);
            }
        });
}
