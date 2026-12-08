.PHONY: dev test eval

dev:
	cd backend && .venv/Scripts/uvicorn main:app --reload --port 8000 & \
	cd frontend && npm run dev

test:
	cd backend && .venv/Scripts/pytest -v

eval:
	cd backend && .venv/Scripts/python eval/run_eval.py
