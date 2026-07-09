import tensorflow as tf
from tensorflow.keras import layers, models

# 1. Dataset Loaders
train_ds = tf.keras.utils.image_dataset_from_directory(
    "Food_Data",
    validation_split=0.2,
    subset="training",
    seed=123,
    image_size=(224, 224),
    batch_size=32
)

val_ds = tf.keras.utils.image_dataset_from_directory(
    "Food_Data",
    validation_split=0.2,
    subset="validation",
    seed=123,
    image_size=(224, 224),
    batch_size=32
)

# 2. IMPORTANT: Preprocessing (Ye accuracy badhayega)
# MobileNetV2 expects pixels between -1 and 1
def preprocess(img, label):
    img = tf.keras.applications.mobilenet_v2.preprocess_input(img)
    return img, label

train_ds = train_ds.map(preprocess)
val_ds = val_ds.map(preprocess)

# 3. Model Architecture
base_model = tf.keras.applications.MobileNetV2(input_shape=(224, 224, 3), include_top=False, weights='imagenet')
base_model.trainable = False 

model = models.Sequential([
    base_model,
    layers.GlobalAveragePooling2D(),
    layers.Dense(2, activation='softmax') # 2 because Fresh and Spoiled
])

model.compile(optimizer='adam', loss='sparse_categorical_crossentropy', metrics=['accuracy'])

# 4. Train for more epochs
print("Training started... Accuracy should go above 0.80!")
model.fit(train_ds, validation_data=val_ds, epochs=10) # 10 epochs minimum

model.save('food_analyzer_model.h5')
print("New Brain Saved!")