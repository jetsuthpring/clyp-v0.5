"""Local multilingual text embeddings (no API, no cost). Default since Phase 8: paraphrase-multilingual-MiniLM-L12-v2
(Apache-2.0), int8 ONNX, 384 dims; it won the golden-set bake-off, above all on Burmese (AUDIT.md). e5-small and bge-m3
stay available for comparison (tests/run_eval.py).
English and Burmese land in the same space, so a Burmese line finds English-described assets.

e5 wants "query: " on search text and "passage: " on asset text. Vectors are L2-normalised: cosine = dot product.
"""
import hashlib, os

import numpy as np

from . import paths

_MODELS = {
    # name: (folder, onnx file, query prefix, passage prefix, pooling)
    "multilingual-e5-small": ("multilingual-e5-small", "onnx/model_quantized.onnx", "query: ", "passage: ", "mean"),
    "paraphrase-multilingual-MiniLM-L12-v2": ("paraphrase-multilingual-MiniLM-L12-v2", "onnx/model_quantized.onnx", "", "", "mean"),
    "bge-m3": ("bge-m3", "onnx/model_quantized.onnx", "", "", "cls"),
}
_cache = {}


class Embedder:
    def __init__(self, name: str = paths.DEFAULT_MODEL):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        folder, onnx, self.qp, self.pp, self.pool = _MODELS[name]
        base = f"{paths.MODELS}/{folder}"
        if not os.path.exists(f"{base}/{onnx}"):
            raise SystemExit(f"model {name} is not downloaded: run  python3 -m brain.cli model {name}")
        self.name = name
        self.tok = Tokenizer.from_file(f"{base}/tokenizer.json")
        self.tok.enable_truncation(max_length=256)
        self.tok.enable_padding(pad_id=self.tok.token_to_id("<pad>") or 0, pad_token="<pad>")
        so = ort.SessionOptions(); so.intra_op_num_threads = max(1, (os.cpu_count() or 4) - 2)
        self.sess = ort.InferenceSession(f"{base}/{onnx}", so, providers=["CPUExecutionProvider"])
        self.inputs = {i.name for i in self.sess.get_inputs()}
        self.dim = None

    def _run(self, texts):
        enc = self.tok.encode_batch(texts)
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": mask}
        if "token_type_ids" in self.inputs:
            feed["token_type_ids"] = np.zeros_like(ids)
        out = self.sess.run(None, feed)[0]
        if self.pool == "cls":
            v = out[:, 0]
        else:
            m = mask[..., None].astype(np.float32)
            v = (out * m).sum(1) / np.clip(m.sum(1), 1e-9, None)
        v = v / np.clip(np.linalg.norm(v, axis=1, keepdims=True), 1e-9, None)
        self.dim = v.shape[1]
        return v.astype(np.float32)

    def passages(self, texts, batch=32):
        out = [self._run([self.pp + t for t in texts[i:i + batch]]) for i in range(0, len(texts), batch)]
        return np.vstack(out) if out else np.zeros((0, 384), np.float32)

    def query(self, text):
        return self._run([self.qp + text])[0]


def get(name: str = paths.DEFAULT_MODEL) -> Embedder:
    if name not in _cache:
        _cache[name] = Embedder(name)
    return _cache[name]


def text_hash(t: str) -> str:
    return hashlib.sha1(t.encode("utf-8")).hexdigest()[:16]
