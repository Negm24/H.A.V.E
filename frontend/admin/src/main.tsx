import { AppMaintenance, BrandErrorBoundary, installAppIcon } from '@have/shared/brand'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createAppI18n } from '@have/shared/i18n'
import { initializeTelemetry } from '@have/shared/telemetry/react'
import '@have/shared/styles'
import App from './app/App'

installAppIcon()
initializeTelemetry('admin')
await createAppI18n('admin')
createRoot(document.getElementById('root')!).render(<StrictMode><BrandErrorBoundary app="admin"><AppMaintenance app="admin" /><App /></BrandErrorBoundary></StrictMode>)
