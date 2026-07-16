import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/big-shoulders-display/700.css'
import '@fontsource/big-shoulders-display/900.css'
import '@fontsource-variable/azeret-mono'
import './styles/index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
