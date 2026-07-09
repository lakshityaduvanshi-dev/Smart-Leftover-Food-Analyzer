import zipfile
import os

# 1. This is the variable name (the nickname for your file)
zip_file_name = "fooddata.zip"  

# 2. Extract it (Notice we use zip_file_name here now!)
with zipfile.ZipFile(zip_file_name, 'r') as zip_ref:
    print("Extracting files... please wait.")
    zip_ref.extractall("Food_Data")
    print("Done! Your images are now in the 'Food_Data' folder.")

# 3. Check what's inside
folders = os.listdir("Food_Data")
print(f"Folders found: {folders}")