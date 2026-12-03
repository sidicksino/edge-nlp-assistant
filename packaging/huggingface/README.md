---
license: apache-2.0
base_model:
  - Qwen/Qwen2.5-1.5B-Instruct
  - sentence-transformers/all-MiniLM-L6-v2
tags:
  - gguf
  - llama.cpp
  - rag
  - offline
library_name: gguf
---

# SINO Edge models

The model files downloaded by the **SINO Edge** desktop app (offline PDF question answering).
Quantized with llama.cpp for the course project *SINO Edge* (Project #26).

| File | Model | Format | Size | sha256 |
|---|---|---|---|---|
| `qwen2.5-1.5b-instruct-q4_k_m.gguf` | Qwen2.5-1.5B-Instruct | Q4_K_M (4-bit, default) | 986 MB | `eff36561b08b75dd008200d72235c70d61d999f615d7654ab43794339ca62e12` |
| `qwen2.5-1.5b-instruct-q8_0.gguf` | Qwen2.5-1.5B-Instruct | Q8_0 (8-bit) | 1.65 GB | `9dbe507cb01f182a54d7159f99c35454a3e2d634a8d341ca0a2d1b7899df5229` |
| `all-minilm-l6-v2-f32.gguf` | all-MiniLM-L6-v2 (search) | F32 | 91 MB | `8b4455a0a3638fbaf4078c87fa3e08d3f9266ca8cc99593df6c2f4a5048e345a` |

The app checks each file against its sha256 after downloading.

## Results (MacBook Pro M1 Pro, CPU only, 8 threads)

| Model | Memory | Writing speed | Accuracy on our 10 test questions |
|---|---|---|---|
| Q4_K_M | 1350 MB | 69.6 tokens/s | 100% (hybrid MiniLM + BM25 search) |
| Q8_0 | 2041 MB | 55.9 tokens/s | 100% |

The MiniLM GGUF gives the same embeddings as the original PyTorch model (cosine 1.0000 on all 99 test passages).

## How they were made

```bash
# Qwen: Hugging Face model -> F16 GGUF -> quantized
python llama.cpp/convert_hf_to_gguf.py Qwen2.5-1.5B-Instruct --outtype f16 --outfile qwen2.5-1.5b-instruct-f16.gguf
llama.cpp/build/bin/llama-quantize qwen2.5-1.5b-instruct-f16.gguf qwen2.5-1.5b-instruct-q4_k_m.gguf Q4_K_M
llama.cpp/build/bin/llama-quantize qwen2.5-1.5b-instruct-f16.gguf qwen2.5-1.5b-instruct-q8_0.gguf Q8_0

# MiniLM: sentence-transformers model -> F32 GGUF
python llama.cpp/convert_hf_to_gguf.py all-MiniLM-L6-v2 --outtype f32 --outfile all-minilm-l6-v2-f32.gguf
```

## Licenses

Qwen2.5-1.5B-Instruct and all-MiniLM-L6-v2 are released under the Apache 2.0 license by their authors
(Qwen team, Alibaba Cloud; sentence-transformers). These files are unchanged apart from the conversion and quantization.
