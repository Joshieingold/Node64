use base64::Engine as _;
use espeak_ng::{EspeakNg, Parameter};
use std::path::PathBuf;
use std::sync::Mutex;

/// Embedded pure-Rust eSpeak NG engine. The English dictionary and phoneme
/// tables are compiled into the binary, so move announcements work without any
/// system text-to-speech program such as `say`, `espeak-ng`, or PowerShell.
pub struct SpeechState {
    engine: Mutex<Option<EspeakNg>>,
}

impl Default for SpeechState {
    fn default() -> Self {
        Self {
            engine: Mutex::new(None),
        }
    }
}

fn ensure_engine(guard: &mut Option<EspeakNg>) -> Result<(), String> {
    if guard.is_some() {
        return Ok(());
    }
    let data_dir = std::env::temp_dir().join("node64-espeak-ng-data");
    std::fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    espeak_ng::install_bundled_language(&data_dir, "en")
        .map_err(|error| error.to_string())?;
    let mut engine =
        EspeakNg::with_data_dir("en", &data_dir).map_err(|error| error.to_string())?;
    engine.set_parameter(Parameter::Rate, 164);
    *guard = Some(engine);
    Ok(())
}

/// Build a 16-bit mono PCM WAV container around the synthesizer output.
pub(crate) fn wav_from_pcm(samples: &[i16], sample_rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut wav = Vec::with_capacity(44 + data_len as usize);
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_len).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
    wav.extend_from_slice(&1u16.to_le_bytes()); // mono
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes());
    wav.extend_from_slice(&16u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());
    for sample in samples {
        wav.extend_from_slice(&sample.to_le_bytes());
    }
    wav
}

pub(crate) fn synthesize_wav(text: &str) -> Result<Vec<u8>, String> {
    let data_dir: PathBuf = std::env::temp_dir().join("node64-espeak-ng-data");
    std::fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    espeak_ng::install_bundled_language(&data_dir, "en")
        .map_err(|error| error.to_string())?;
    let mut engine =
        EspeakNg::with_data_dir("en", &data_dir).map_err(|error| error.to_string())?;
    engine.set_parameter(Parameter::Rate, 164);
    let (samples, rate) = engine.synth(text).map_err(|error| error.to_string())?;
    Ok(wav_from_pcm(&samples, rate))
}

/// Synthesize an announcement and return it as a base64-encoded WAV that the
/// frontend plays through the Web Audio API.
#[tauri::command]
pub fn n64_speak_text(
    state: tauri::State<'_, SpeechState>,
    text: String,
) -> Result<String, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(String::new());
    }
    let mut guard = state.engine.lock().map_err(|error| error.to_string())?;
    ensure_engine(&mut guard)?;
    let engine = guard.as_ref().ok_or_else(|| "Speech engine unavailable".to_string())?;
    let (samples, rate) = engine.synth(text).map_err(|error| error.to_string())?;
    let wav = wav_from_pcm(&samples, rate);
    Ok(base64::engine::general_purpose::STANDARD.encode(wav))
}

#[tauri::command]
pub fn n64_stop_speech() -> Result<(), String> {
    // Playback lives in the webview's Web Audio context, which stops the
    // current source directly. Nothing to do in the backend.
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav_header_is_valid() {
        let wav = wav_from_pcm(&[0, 100, -100, 32767], 22050);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(u32::from_le_bytes([wav[24], wav[25], wav[26], wav[27]]), 22050);
        assert_eq!(wav.len(), 44 + 8);
    }

    #[test]
    fn embedded_engine_synthesizes_audio() {
        let wav = synthesize_wav("White: Pawn to e4").expect("synthesis should succeed");
        assert_eq!(&wav[0..4], b"RIFF");
        assert!(wav.len() > 1000);
    }
}
