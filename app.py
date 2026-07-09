from flask import Flask, render_template, request, jsonify, session
import tensorflow as tf
import numpy as np
from PIL import Image
import io
import datetime
import os
import json

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'dev-secret-change-in-production')

# ─── Model Loading ────────────────────────────────────────────────────────────
MODEL_PATH = os.environ.get('MODEL_PATH', 'food_analyzer_model.h5')
model = None

if os.path.exists(MODEL_PATH):
    try:
        model = tf.keras.models.load_model(MODEL_PATH)
        print(f"✅  Model loaded → {MODEL_PATH}")
    except Exception as e:
        print(f"❌  Model load failed: {e}")
else:
    print(f"⚠️   Model not found at '{MODEL_PATH}'. /predict will return 503.")

# ─── Knowledge Base ───────────────────────────────────────────────────────────
FOOD_DB = {
    "Fresh": {
        "status": "Safe for Consumption",
        "grade": "A",
        "color": "fresh",
        "shelf_life_days": 7,
        "tip": "Store in a cool, dry place. Keep away from direct sunlight to preserve nutrients.",
        "storage": "Refrigerate below 4 °C for maximum shelf life.",
        "recipes": [
            {"name": "Fresh Garden Salad",    "time": "10 min", "difficulty": "Easy"},
            {"name": "Healthy Fruit Bowl",    "time": "5 min",  "difficulty": "Easy"},
            {"name": "Stir-Fry Medley",       "time": "20 min", "difficulty": "Medium"},
            {"name": "Natural Juice Extract", "time": "10 min", "difficulty": "Easy"},
        ],
        "nutrition_boost": "High in vitamins, antioxidants, and dietary fibre.",
        "co2_saved_kg": 0.5,
        "waste_saved_g": 250,
    },
    "Rotten": {
        "status": "Unsafe — Do Not Consume",
        "grade": "F",
        "color": "rotten",
        "shelf_life_days": 0,
        "tip": "Discard immediately. Consumption can cause food poisoning.",
        "storage": "Dispose in a sealed compost or organic waste bin.",
        "recipes": [],
        "nutrition_boost": "N/A — pathogen risk detected.",
        "co2_saved_kg": 0,
        "waste_saved_g": 0,
    }
}

# ─── Session stats helpers ────────────────────────────────────────────────────
def _init_stats():
    if 'total_scans' not in session:
        session['total_scans']   = 0
        session['fresh_count']   = 0
        session['co2_saved']     = 0.0
        session['waste_saved_g'] = 0

# ─── Routes ───────────────────────────────────────────────────────────────────
@app.route('/')
def index():
    _init_stats()
    return render_template('index.html')

@app.route('/health')
def health():
    return jsonify({
        "status": "ok",
        "model_loaded": model is not None,
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z"
    })

@app.route('/stats')
def stats():
    _init_stats()
    return jsonify({
        "total_scans":   session.get('total_scans', 0),
        "fresh_count":   session.get('fresh_count', 0),
        "co2_saved":     round(session.get('co2_saved', 0.0), 2),
        "waste_saved_g": session.get('waste_saved_g', 0),
    })

@app.route('/predict', methods=['POST'])
def predict():
    _init_stats()

    if model is None:
        return jsonify({"error": "Model not loaded. Please check server configuration."}), 503

    if 'file' not in request.files:
        return jsonify({"error": "No image received."}), 400

    file = request.files['file']

    # File size guard (10 MB)
    file.seek(0, 2)
    if file.tell() > 10 * 1024 * 1024:
        return jsonify({"error": "Image too large. Maximum size is 10 MB."}), 413
    file.seek(0)

    try:
        img = Image.open(io.BytesIO(file.read())).convert('RGB')
        img = img.resize((224, 224))
        img_array = np.expand_dims(np.array(img).astype(np.float32), axis=0)
        img_array = tf.keras.applications.mobilenet_v2.preprocess_input(img_array)

        preds   = model.predict(img_array, verbose=0)
        labels  = ['Fresh', 'Rotten']
        idx     = int(np.argmax(preds))
        result  = labels[idx]
        conf    = float(np.max(preds) * 100)

        info    = FOOD_DB[result]
        today   = datetime.date.today()
        expiry  = (today + datetime.timedelta(days=info['shelf_life_days'])).strftime("%d %b %Y")

        # Update session stats
        session['total_scans']   = session.get('total_scans', 0) + 1
        if result == 'Fresh':
            session['fresh_count']   = session.get('fresh_count', 0) + 1
            session['co2_saved']     = round(session.get('co2_saved', 0.0) + info['co2_saved_kg'], 2)
            session['waste_saved_g'] = session.get('waste_saved_g', 0) + info['waste_saved_g']
        session.modified = True

        return jsonify({
            "result":        result,
            "confidence":    round(conf, 1),
            "expiry":        expiry,
            "grade":         info['grade'],
            "status":        info['status'],
            "tip":           info['tip'],
            "storage":       info['storage'],
            "recipes":       info['recipes'],
            "nutrition":     info['nutrition_boost'],
            "co2_saved":     info['co2_saved_kg'],
            "waste_saved_g": info['waste_saved_g'],
            "session_stats": {
                "total_scans":   session['total_scans'],
                "fresh_count":   session['fresh_count'],
                "co2_saved":     session['co2_saved'],
                "waste_saved_g": session['waste_saved_g'],
            }
        })

    except Exception as e:
        app.logger.error(f"Prediction error: {e}")
        return jsonify({"error": "Analysis failed. Please try a clearer image."}), 500

if __name__ == '__main__':
    debug = os.environ.get('FLASK_ENV') != 'production'
    app.run(debug=debug, port=5000)
# Load the sustainability model
with open('sustainability_model.pkl', 'rb') as f:
    sust_data = pickle.load(f)
    sust_model = sust_data['model']

