# SPDX-License-Identifier: GPL-2.0-or-later
"""Seeds, AMD/ROCm device detection and run records (for the top-40 code review)."""
import json, os, platform, random, subprocess, sys, time
import numpy as np


def seed_everything(seed: int) -> None:
    os.environ["PYTHONHASHSEED"] = str(seed)
    random.seed(seed)
    np.random.seed(seed)
    try:
        import torch
        torch.manual_seed(seed)
        if torch.cuda.is_available():          # on ROCm builds this is the HIP device
            torch.cuda.manual_seed_all(seed)
        torch.backends.cudnn.deterministic = True   # MIOpen on ROCm honours the same flags
        torch.backends.cudnn.benchmark = False
        torch.use_deterministic_algorithms(True, warn_only=True)
    except ImportError:
        pass


def accel_info() -> dict:
    """Report the accelerator. On PyTorch-for-ROCm, torch.version.hip is set and device 'cuda' maps to the AMD GPU."""
    info = {"python": sys.version.split()[0], "platform": platform.platform()}
    try:
        import torch
        info["torch"] = torch.__version__
        info["torch_hip"] = getattr(torch.version, "hip", None)
        info["torch_cuda"] = getattr(torch.version, "cuda", None)
        info["gpu_available"] = bool(torch.cuda.is_available())
        if torch.cuda.is_available():
            info["gpu_name"] = torch.cuda.get_device_name(0)
        info["backend"] = "ROCm/HIP (AMD)" if info["torch_hip"] else ("CUDA" if info["torch_cuda"] else "CPU")
    except ImportError:
        info["torch"] = None
        info["backend"] = "CPU (no torch)"
    for mod in ("numpy", "sklearn", "lightgbm"):
        try:
            info[mod] = __import__(mod).__version__
        except Exception:
            info[mod] = None
    return info


def torch_device():
    import torch
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")   # 'cuda' == HIP on ROCm


def git_sha() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, timeout=5).stdout.strip() or "unknown"
    except Exception:
        return "unknown"


def write_run_record(out_dir: str, record: dict) -> str:
    os.makedirs(out_dir, exist_ok=True)
    rid = time.strftime("%Y%m%dT%H%M%S")
    path = os.path.join(out_dir, f"{rid}.json")
    record = {"run_id": rid, "git_sha": git_sha(), "accel": accel_info(), **record}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2, ensure_ascii=False, default=str)
    return path


if __name__ == "__main__":
    print(json.dumps(accel_info(), indent=2))
