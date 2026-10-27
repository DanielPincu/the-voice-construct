import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Voice = { id: string; name: string; description: string }
type Recording = {
  id: string
  title: string
  voice: string
  createdAt: string
  duration: number
  elapsed: number
}
type Job = {
  id: string
  status: 'running' | 'cancelling' | 'saving' | 'completed' | 'cancelled' | 'failed'
  totalSegments: number
  completedSegments: number
