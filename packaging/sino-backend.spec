# PyInstaller recipe for the packaged AI engine.  Built by packaging/build_backend.py.
# "onedir" (a folder, not one big file): starts in about a second, because nothing
# has to be unpacked at every launch. Tauri ships the folder inside the app.
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules

ROOT = Path(SPECPATH).parent

a = Analysis(
    [str(ROOT / "packaging" / "sino-backend.py")],
    pathex=[str(ROOT)],
    binaries=collect_dynamic_libs("llama_cpp"),            # llama.cpp / ggml native libraries
    datas=collect_data_files("llama_cpp"),
    hiddenimports=collect_submodules("uvicorn") + ["backend.netguard"],  # uvicorn loads parts by name
    # Installed on the development Mac (Streamlit, scripts) but never used by the engine.
    # PIL: optional in pypdf (images only). Keeps the app ~4x smaller.
    excludes=["torch", "sentence_transformers", "transformers", "streamlit", "pandas", "pyarrow",
              "PIL", "matplotlib", "tkinter", "scipy", "sklearn", "IPython", "pytest",
              "huggingface_hub", "hf_xet", "safetensors", "tokenizers", "yaml", "httpx", "httpx2",
              "tqdm", "altair", "pydeck", "tornado", "watchdog", "gitpython", "git"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="sino-backend",
          console=True,      # needs stdin/stdout (ready line, lifeline); Tauri hides the window
          strip=False, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name="sino-backend")
