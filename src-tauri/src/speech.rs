use std::io;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

/// Tracks the currently speaking child process so a new move can interrupt the
/// previous announcement (and so switching TTS off stops speech immediately).
#[derive(Default)]
pub struct SpeechState {
    child: Mutex<Option<Child>>,
}

impl SpeechState {
    fn stop_child(&self) {
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }

    fn speak(&self, text: &str) -> Result<(), String> {
        self.stop_child();
        let child = spawn_speech(text).map_err(|error| error.to_string())?;
        if let Ok(mut guard) = self.child.lock() {
            *guard = Some(child);
        }
        Ok(())
    }
}

impl Drop for SpeechState {
    fn drop(&mut self) {
        self.stop_child();
    }
}

#[tauri::command]
pub fn n64_speak_text(state: tauri::State<'_, SpeechState>, text: String) -> Result<(), String> {
    let text = text.trim();
    if text.is_empty() {
        state.stop_child();
        return Ok(());
    }
    state.speak(text)
}

#[tauri::command]
pub fn n64_stop_speech(state: tauri::State<'_, SpeechState>) -> Result<(), String> {
    state.stop_child();
    Ok(())
}

#[cfg(target_os = "macos")]
fn spawn_speech(text: &str) -> io::Result<Child> {
    Command::new("say")
        .arg(text)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

#[cfg(target_os = "windows")]
fn spawn_speech(text: &str) -> io::Result<Child> {
    // Pass the text through the environment so quotes or other characters in
    // the announcement can never break out of the PowerShell command line.
    let script = "Add-Type -AssemblyName System.Speech; \
        $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer; \
        $speaker.Speak($env:NODE64_TTS_TEXT)";
    Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("NODE64_TTS_TEXT", text)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

#[cfg(all(unix, not(target_os = "macos")))]
fn spawn_speech(text: &str) -> io::Result<Child> {
    // Prefer command-line synthesizers that stay alive while speaking so that
    // stop/kill actually cancels the audio. Fall back to speech-dispatcher.
    const CANDIDATES: &[(&str, &[&str])] = &[
        ("espeak-ng", &["-s", "160"]),
        ("espeak", &["-s", "160"]),
        ("spd-say", &["-w", "-r", "0"]),
    ];

    let mut not_found = None;
    for (program, args) in CANDIDATES {
        match Command::new(program)
            .args(*args)
            .arg(text)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            Ok(child) => return Ok(child),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                not_found = Some(error);
            }
            Err(error) => return Err(error),
        }
    }

    Err(not_found.unwrap_or_else(|| {
        io::Error::new(
            io::ErrorKind::NotFound,
            "No text-to-speech program found (install espeak-ng, espeak, or speech-dispatcher)",
        )
    }))
}

#[cfg(not(any(unix, target_os = "windows")))]
fn spawn_speech(_text: &str) -> io::Result<Child> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "Text-to-speech is not supported on this platform",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stopping_without_previous_speech_is_a_noop() {
        let state = SpeechState::default();
        state.stop_child();
        assert!(state.child.lock().unwrap().is_none());
    }
}
