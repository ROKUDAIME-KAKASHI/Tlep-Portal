"""Start the TLEP portal on this computer: http://localhost:8200"""
import os

from tlep import create_app

app = create_app()

if __name__ == "__main__":
    from waitress import serve
    port = int(os.environ.get("PORT", "8200"))
    first = app.config["FOLDER"] / "first-login.txt"
    print(f"TLEP portal: http://localhost:{port}" + (f"\nThe Office's first login is in {first}" if first.exists() else ""), flush=True)
    serve(app, host=os.environ.get("HOST", "127.0.0.1"), port=port, threads=8)
