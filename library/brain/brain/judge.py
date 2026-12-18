"""The picture judge: a local CLIP model looks at the picture itself (no API, no cost).

the owner 2026-11-09 chose "Pinterest+judge": titles and tags can't tell what a picture shows, so this scores the pixels.
  subject(): does the picture show what is being said? ("a photo of a ladder into the sky")
  vibe():    does it look like the owner's looks (looks.json), and not like a cheap stock photo, clip art, a screenshot of text,
             a 3D render or a blurry snapshot?
Model: Xenova/clip-vit-base-patch32 (MIT), quantized ONNX, in library/brain/models/clip-vit-base-patch32.
Vectors are L2-normalised; image embeddings are cached by file path + size + mtime.
"""
import json, os

import numpy as np

from . import paths

MODEL = os.path.join(paths.MODELS, "clip-vit-base-patch32")
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], np.float32); STD = np.array([0.26862954, 0.26130258, 0.27577711], np.float32)
SCALE = 100.0                      # CLIP's own logit scale
BAD = ["a low quality blurry photo", "a cheap stock photo on a white background", "clip art", "a cartoon illustration",
       "a screenshot of text", "a 3d render", "an amateur snapshot with harsh flash", "a meme with text", "a product photo on white"]
BANK = ["a person", "a group of people", "a building", "a city street", "a landscape", "an object on a table", "food", "a vehicle",
        "an animal", "a document", "a crowd", "a room interior", "the sky", "a machine", "a sign", "nature"]
LOOK_PROMPT = {
    "cinematic": "a cinematic film still with dramatic light",
    "vintage": "a vintage analog film photograph",
    "dreamy": "a dreamy ethereal hazy photograph",
    "moody": "a moody melancholic night photograph",
    "romantic": "a romantic poetic intimate photograph",
    "mysterious": "a mysterious foggy desaturated photograph",
    "light": "a golden hour photograph with warm backlight",
    "philosophy": "a classical painting or marble statue, contemplative",
    "editorial": "an editorial lifestyle photograph in natural light with muted colours",
    "surreal": "a surreal conceptual fine art photograph",
}


def available():
    return all(os.path.exists(os.path.join(MODEL, f)) for f in ("tokenizer.json", "onnx/text_model_quantized.onnx", "onnx/vision_model_quantized.onnx"))


class Judge:
    def __init__(self):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        if not available():
            raise SystemExit(f"the picture judge is not downloaded: {MODEL}")
        so = ort.SessionOptions(); so.intra_op_num_threads = max(1, (os.cpu_count() or 4) - 2)
        self.text = ort.InferenceSession(f"{MODEL}/onnx/text_model_quantized.onnx", so, providers=["CPUExecutionProvider"])
        self.vision = ort.InferenceSession(f"{MODEL}/onnx/vision_model_quantized.onnx", so, providers=["CPUExecutionProvider"])
        self.tok = Tokenizer.from_file(f"{MODEL}/tokenizer.json")
        self.tok.enable_truncation(max_length=77); self.tok.enable_padding(pad_id=49407, pad_token="<|endoftext|>")
        self.cache_file = os.path.join(paths.BRAIN, "judge_cache.npz"); self._img = {}
        try:
            z = np.load(self.cache_file, allow_pickle=False); self._img = dict(zip(z["keys"].tolist(), z["vecs"]))
        except Exception:
            pass
        self._txt = {}

    @staticmethod
    def _norm(v):
        return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

    def texts(self, ts):
        need = [t for t in ts if t not in self._txt]
        if need:
            enc = self.tok.encode_batch(need)
            ids = np.array([e.ids for e in enc], np.int64); feed = {"input_ids": ids}
            if "attention_mask" in {i.name for i in self.text.get_inputs()}:
                feed["attention_mask"] = np.array([e.attention_mask for e in enc], np.int64)
            outs = dict(zip([o.name for o in self.text.get_outputs()], self.text.run(None, feed)))
            v = self._norm(outs.get("text_embeds", list(outs.values())[0]))
            self._txt.update(zip(need, v))
        return np.stack([self._txt[t] for t in ts])

    def _pixels(self, path):
        from PIL import Image
        return self._pixels_pil(Image.open(path))

    def _pixels_pil(self, im):
        from PIL import Image
        im = im.convert("RGB"); s = 224 / min(im.size)
        im = im.resize((max(224, round(im.width * s)), max(224, round(im.height * s))), Image.BICUBIC)
        x, y = (im.width - 224) // 2, (im.height - 224) // 2; im = im.crop((x, y, x + 224, y + 224))
        return ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)

    def images(self, files):
        keys = []
        for f in files:
            st = os.stat(f); keys.append(f"{os.path.abspath(f)}|{st.st_size}|{int(st.st_mtime)}")
        need = [(k, f) for k, f in zip(keys, files) if k not in self._img]
        for i in range(0, len(need), 16):
            chunk = need[i:i + 16]; px = np.stack([self._pixels(f) for _, f in chunk])
            outs = dict(zip([o.name for o in self.vision.get_outputs()], self.vision.run(None, {"pixel_values": px})))
            v = self._norm(outs.get("image_embeds", list(outs.values())[0]))
            self._img.update({k: e for (k, _), e in zip(chunk, v)})
        if need:
            try:
                np.savez(self.cache_file, keys=np.array(list(self._img)), vecs=np.stack(list(self._img.values())))
            except Exception:
                pass
        return np.stack([self._img[k] for k in keys])

    @staticmethod
    def _soft(sims):
        e = np.exp((sims - sims.max(axis=-1, keepdims=True)) * SCALE); return e / e.sum(axis=-1, keepdims=True)

    def subject(self, files, idea):
        """0-1 per picture: how surely it shows the idea. The idea's similarity is measured against the same picture's
        similarity to a bank of generic subjects (each picture and each idea has its own baseline), so 0 = no more about
        the idea than about anything, 1 = clearly it (a margin of 0.07 or more)."""
        return np.clip((self.margins(files, [idea])[0] - 0.01) / 0.06, 0, 1)

    def margins(self, files, ideas):
        """(len(ideas), len(files)) raw margins: how much more each picture is about each idea than about anything."""
        I = self.images(files); T = self.texts([f"a photo of {x}" for x in ideas]); B = self.texts([f"a photo of {b}" for b in BANK])
        return (I @ T.T).T - np.median(I @ B.T, axis=1)[None, :]

    def meaning(self, files, show, nots=()):
        """Per picture: (0-1 how surely it shows the best of the show ideas, True if it is closer to a `not` reading,
        the literal trap, than to that idea)."""
        S = self.margins(files, list(show)); best = S.max(0)
        trap = np.zeros(len(files), bool)
        if nots:
            N = self.margins(files, list(nots)).max(0); trap = N > best
        return np.clip((best - 0.01) / 0.06, 0, 1), trap

    def vibe(self, files, looks):
        """(0-1 the looks win, 0-1 a bad kind wins) per picture."""
        lp = [LOOK_PROMPT[k] for k in looks if k in LOOK_PROMPT] or [LOOK_PROMPT["cinematic"]]
        T = self.texts(lp + BAD); I = self.images(files); p = self._soft(I @ T.T)
        return p[:, :len(lp)].sum(1), p[:, len(lp):].max(1)
