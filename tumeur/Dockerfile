FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/cache/huggingface

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# torch depuis l'index CPU : la roue PyPI par défaut embarque ~3 Go de CUDA inutiles ici.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
    && pip install --no-cache-dir -r requirements.txt

COPY modele/ modele/
COPY api.py .

EXPOSE 7100

# Le backend enchaîne les deux modèles : une connexion reste parfois
# inactive plus de 5 s (défaut d'uvicorn) et serait coupée en pleine analyse.
CMD ["uvicorn", "api:app", "--host", "0.0.0.0", "--port", "7100", "--timeout-keep-alive", "120"]
