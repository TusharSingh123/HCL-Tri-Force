# AppTrack Client (`/client`)

React + TypeScript + Vite frontend implementing the `/client` contract in `PROJECT_SPEC.md`.

## Stack
- React + TypeScript + Vite (`port 5173`)
- React Router (`react-router-dom`)
- TanStack Query (`@tanstack/react-query`)
- Axios (`/api/v1` + JWT bearer & refresh interceptor)
- Tailwind CSS (`@tailwindcss/vite`)

## Running Locally
```bash
cd client
cp .env.example .env
npm install
npm run dev
```

### Live Backend vs Fixture Mock Mode
- **Live Backend:** Set `VITE_API_BASE_URL=http://localhost:5000/api/v1` and `VITE_USE_MOCK=false` in `client/.env`.
- **Standalone Fixture Mock Mode:** Set `VITE_USE_MOCK=true` (or toggle the **Mock Mode / Live API** pill in the header) to run against the `PROJECT_SPEC.md` seed fixtures (`customer1@demo.com`, `customer2@demo.com`, `manager@demo.com`, `admin@demo.com`, password `Password123!`).

## Tests & Build
```bash
npm test
npm run build
```
