# Guía Integral de Testing - Frontend Dovela

## 1. Resumen Ejecutivo

| Categoría | Suites | Tests | Estado |
|-----------|---------|-------|--------|
| Unitarios e Integración | 53 suites | 361 tests | ✅ Todos pasan |
| Smoke Tests | 3 suites | ~15 tests | ⚠️ Falla por import faltante |

## 2. Cómo Ejecutar Tests

### Tests Unitarios (Vitest)

| Comando | Descripción |
|---------|-------------|
| `npm test` | Ejecutar todos los tests unitarios/integración |
| `npm run test:watch` | Modo watch (re-ejecuta al guardar) |
| `npx vitest run FILE` | Ejecutar un archivo específico |
| `npx vitest run --reporter=verbose` | Salida detallada |
| `npx vitest run --coverage` | Con reporte de cobertura |

### Validación en navegador

Se hace con Chrome DevTools MCP. Las reglas están en `../../AGENTS.md`.

### Auditorías

| Comando | Descripción |
|---------|-------------|
| `npm run audit:preflight` | Auditoría completa (AST + arrays) |
| `npm run audit:ast` | Análisis AST del código |
| `npm run audit:arrays` | Verificación de arrays |
| `npm run audit:arrays:strict` | Arrays modo estricto |

## 4. Distribución de Tests

```
src/__tests__/                          # Tests unitarios e integración (Vitest)
├── App.smoke.test.js                   # ⚠️ Smoke - falla por import
├── Login.smoke.test.js                 # ⚠️ Smoke - falla por import  
├── Navigation.smoke.test.js            # ⚠️ Smoke - falla por import
├── Dashboard.integration.test.js       # ✅ Integración - dashboard widgets
├── clock*.test.js (varios)             # ✅ Unit - lógica de relojes legales
├── fun*.test.js (varios)               # ✅ Unit/Integration - módulo FUN
├── submit*.test.js (varios)            # ✅ Unit - módulo ventanilla
└── ...más archivos                     # ✅ Unit/Integration diversos
```

## 5. Convenciones de Nombrado

| Sufijo | Tipo | Herramientas | Propósito |
|--------|------|--------------|-----------|
| `.smoke.test.js` | Smoke | Vitest + RTL | Verifica que componentes montan sin crash |
| `.unit.test.js` | Unitario | Vitest | Lógica pura (cálculos, transformaciones) |
| `.integration.test.js` | Integración | Vitest + RTL | Interacción entre componentes |
| `.render.test.js` | Render | Vitest + RTL | Verifica estructura DOM |
| `.loading.test.js` | Loading | Vitest + RTL | Estados de carga |
| `.workflow.test.js` | Workflow | Vitest + RTL | Flujos multi-paso |

## 8. Problemas Conocidos

1. **3 smoke tests rotos** — `App.smoke.test.js`, `Login.smoke.test.js`, `Navigation.smoke.test.js` fallan porque `funmanage_new.page.js` importa `@/components/ui/select` que no existe. Fix: crear el componente o actualizar el import.

2. **Console warnings preexistentes** — Hay warnings de React y dependencias en runtime que NO son causados por los tests.

## 9. Cómo Agregar Nuevos Tests

### Tests unitarios/integración:
1. Crear archivo en `src/__tests__/` con el sufijo apropiado (`.unit.test.js`, `.integration.test.js`, etc.)
2. Importar el componente o función a testear
3. Usar `describe` y `it`/`test` para organizar
4. Ejecutar: `npx vitest run src/__tests__/NuevoTest.test.js`

## 10. Referencias

- `.github/instructions/testing.instructions.md` — Instrucciones detalladas de testing
- `ai/testing-runbook.md` — Runbook de validación
- `TESTING_EXECUTION_PLAN.md` — Plan de ejecución de tests