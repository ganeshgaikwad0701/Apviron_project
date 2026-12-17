# HSM — Hardware Shop Management System

A full-stack Windows desktop & web Hardware Shop Management System with a clean two-folder structure:

1. **`frontend/`** — **React 19 + Vite + TypeScript + Tailwind CSS** (`frontend/src/`), **Electron 45** (`frontend/electron/`), dependencies (`frontend/node_modules/`), builds (`frontend/dist/`), and packaged Windows executables (`frontend/release/`).
2. **`backend/`** — **Spring Boot 3.5 + Java 21** REST API backend.
3. **Database** — **MySQL 8.4 LTS** (`hardware_shop_db`, 32 tables).

---

## Setup & Commands

1. Configure MySQL credentials in `.env` at the project root (see `.env.example`):
   ```properties
   MYSQL_URL=jdbc:mysql://127.0.0.1:3306/hardware_shop_db?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&tinyInt1isBit=false&serverTimezone=UTC
   MYSQL_USERNAME=root
   MYSQL_PASSWORD=your_mysql_password
   ```

2. Run from either the project root (`npm run ...` forwards to `frontend/`) or inside `frontend/`:
   - **Web Dev Mode (Spring Boot + Vite):** `npm run dev`
   - **Desktop Dev Mode (Spring Boot + Vite + Electron):** `npm run dev:electron`
   - **Package Windows `.exe` (`frontend/release/`):** `npm run electron:build`
   - **Backend Tests (`hardware_shop_test_db`):** `npm run test:backend`
   - **Frontend Typecheck & Build:** `npm run typecheck && npm run build`
