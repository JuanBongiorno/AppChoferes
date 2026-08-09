# App Choferes

Aplicacion web para control diario de camiones:

- Login por usuario (chofer/admin).
- Reporte diario por chofer (1 por dia).
- Guardado local de reportes.
- Panel admin para ver, filtrar, aprobar/rechazar y exportar Excel por rango de fechas.

## Stack

- Next.js 16 (App Router)
- TypeScript
- XLSX (para generar archivos Excel)

## Requisitos

- Node.js 20+

Firebase y Google Sheets son opcionales si queres activar integración cloud luego.

## Configuracion

1. Instalar dependencias:

```bash
npm install
```

2. Crear archivo de entorno:

```bash
cp .env.example .env.local
```

3. Completar variables en `.env.local`.

Variables Firebase cliente:

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

Variables Firebase admin:

- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY` (respetar formato con `\n`)

Variables Google Sheets:

- `GOOGLE_APPS_SCRIPT_URL`
- `GOOGLE_APPS_SCRIPT_TOKEN`

Seguridad seed:

- `SEED_ADMIN_KEY`

## Levantar en local

```bash
npm run dev
```

Abrir `http://localhost:3000`.

## Modo demo automatico (sin credenciales)

Si las variables de Firebase estan vacias en `.env.local`, la app entra en modo demo:

- Login funcional con usuarios default.
- Reportes guardados en archivo local `data/demo-db.json`.
- Panel admin completo (filtro, aprobar/rechazar, y exportar Excel por fechas).
- Regla de 1 reporte por chofer por dia.

Esto permite usar toda la app inmediatamente.

## Seed de usuarios default y camiones

Con la app levantada, ejecutar:

```bash
curl -X POST http://localhost:3000/api/seed-default-users -H "x-seed-key: TU_SEED_ADMIN_KEY"
```

Esto crea/actualiza:

- 8 usuarios chofer (`chofer1@appchoferes.com` ... `chofer8@appchoferes.com`)
- 1 admin (`admin@appchoferes.com`)
- Lista de camiones default

Claves temporales por defecto:

- Choferes: `Chofer123!`
- Admin: `Admin123!`

## Flujo funcional

1. Login en `/login`.
2. Chofer entra a `/chofer` y completa `/chofer/reporte`.
3. Al guardar:
	- Se valida 1 reporte por dia por chofer.
	- Se guarda localmente.
4. Admin revisa en `/admin`, filtra por estado y chofer, y puede aprobar/rechazar.
5. Admin selecciona `Desde/Hasta` y descarga Excel ordenado por camión.

## Exportacion Excel

- Ruta: `GET /api/reportes/export?from=YYYY-MM-DD&to=YYYY-MM-DD&camionId=todos|CAM-01`
- Requiere usuario admin logueado.
- Si `camionId=todos`: genera una hoja por cada camión, ordenadas por camión.
- Si `camionId=CAM-XX`: genera una sola hoja para ese camión.
- Orden de salida en cada hoja: fecha ascendente.
- Formato: `.xlsx`

## Google Apps Script

Crear un Apps Script web app y pegar el ejemplo de [scripts/google-apps-script-example.gs](scripts/google-apps-script-example.gs).

Configurar en Script Properties:

- `APP_SHEETS_TOKEN` con el mismo valor de `GOOGLE_APPS_SCRIPT_TOKEN`

Publicar como Web App con acceso para quien tenga el enlace.

## Seguridad implementada

- API protegida con token Firebase ID.
- Solo chofer crea reportes.
- Solo admin lista todos y cambia estado.
- Usuario logueado no editable en formulario.
- Fecha/hora de reporte registrada en servidor.

## Pendientes recomendados para produccion

- Reglas Firestore estrictas desplegadas (`firestore.rules`).
- Middleware server-side por rol con cookies seguras.
- Cambio forzado de password en primer login.
