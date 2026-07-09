"""
predict.py — standalone CLI tool for testing the model outside Flask.
Usage: python predict.py path/to/image.jpg
"""

import sys
import json
import os
import numpy as np
import tensorflow as tf
from PIL import Image

MODEL_PATH = 'food_analyzer_model.h5'
DB_PATH    = 'food_db.json'

# ── Load model ────────────────────────────────────────────────────────────────
if not os.path.exists(MODEL_PATH):
    print(f"[ERROR] Model not found: {MODEL_PATH}")
    sys.exit(1)

model = tf.keras.models.load_model(MODEL_PATH)

with open(DB_PATH, 'r') as f:
    food_info = json.load(f)

# ── Analyze ───────────────────────────────────────────────────────────────────
def analyze(image_path: str):
    if not os.path.exists(image_path):
        print(f"[ERROR] Image not found: {image_path}")
        return

    # Preprocess
    img = Image.open(image_path).convert('RGB').resize((224, 224))
    arr = np.expand_dims(np.array(img).astype(np.float32), axis=0)
    arr = tf.keras.applications.mobilenet_v2.preprocess_input(arr)

    # Predict
    preds      = model.predict(arr, verbose=0)
    labels     = ['Fresh', 'Rotten']
    idx        = int(np.argmax(preds))
    result     = labels[idx]
    confidence = float(np.max(preds) * 100)

    info = food_info.get(result, {})
    recipes = info.get('recipes', {})
    recipe_names = (
        recipes.get('General', []) if isinstance(recipes, dict) else recipes
    ) if result == 'Fresh' else ['N/A — Disposal Recommended']

    # Output
    width = 50
    border = '─' * width
    print(f"\n┌{border}┐")
    print(f"│{'FreshLens AI Analysis':^{width}}│")
    print(f"├{border}┤")
    print(f"│  Result     : {result:<{width - 15}}│")
    print(f"│  Confidence : {confidence:.1f}%{'':<{width - 18}}│")
    print(f"│  Status     : {info.get('status', 'Unknown'):<{width - 15}}│")
    print(f"├{border}┤")
    print(f"│  Recipes:{'':<{width - 9}}│")
    for r in recipe_names[:3]:
        print(f"│    • {r:<{width - 6}}│")
    print(f"└{border}┘\n")

# ── Entry point ───────────────────────────────────────────────────────────────
if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else 'test.jpg'
    analyze(path)