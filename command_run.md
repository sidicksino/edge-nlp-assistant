brew install cmake
cmake --version


Step 3: install the packages (in the (.venv) terminal)
pip install --upgrade pip
pip install -r requirements.txt

This takes a few minutes. llama-cpp-python is compiled on your Mac, and PyTorch is a large download. Some yellow warnings are normal. It worked if there are no red ERROR lines and it ends with Successfully installed ....

Step 4: download the ORIGINAL model (~3 GB)
hf download Qwen/Qwen2.5-1.5B-Instruct --local-dir original-model
ls -lh original-model && du -sh original-model