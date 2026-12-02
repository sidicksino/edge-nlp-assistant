brew install cmake
cmake --version


Step 3: install the packages (in the (.venv) terminal)
pip install --upgrade pip
pip install -r requirements.txt

This takes a few minutes. llama-cpp-python is compiled on your Mac, and PyTorch is a large download. Some yellow warnings are normal. It worked if there are no red ERROR lines and it ends with Successfully installed ....



Step 4: download the ORIGINAL model (~3 GB)
hf download Qwen/Qwen2.5-1.5B-Instruct --local-dir original-model
ls -lh original-model && du -sh original-model





Step 5: clone and build llama.cpp (new terminal tab)
cd ~/Desktop/Projects/"SINO Edge"
git clone --depth 1 https://github.com/ggml-org/llama.cpp
cd llama.cpp && cmake -B build
cmake --build build --config Release -j 8

deactivate
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements/requirements-convert_hf_to_gguf.txt
python convert_hf_to_gguf.py --help | head -5
./build/bin/llama-quantize --help | head -5








Step 6: convert the original model to FP16 GGUF
python convert_hf_to_gguf.py ../original-model --outtype f16 --outfile ../models/qwen2.5-1.5b-instruct-f16.gguf
This takes 1–2 minutes and should end with a line like Model successfully exported to ../models/qwen2.5-1.5b-instruct-f16.gguf.






Step 7: quantize to Q8_0 and Q4_K_M
./build/bin/llama-quantize ../models/qwen2.5-1.5b-instruct-f16.gguf ../models/qwen2.5-1.5b-instruct-q8_0.gguf Q8_0
./build/bin/llama-quantize ../models/qwen2.5-1.5b-instruct-f16.gguf ../models/qwen2.5-1.5b-instruct-q4_k_m.gguf Q4_K_M
Each run should end with lines like model size = ... MB and quant size = ... MB.

ls -l ../models && ls -lh ../models
deactivate