.PHONY: install backend frontend test dev

PYTHON ?= python3

install:
	npm install
	cd backend && $(PYTHON) -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt

backend:
	cd backend && bash start-backend.sh

frontend:
	npm run dev

test:
	pytest -q

dev:
	bash start.sh
