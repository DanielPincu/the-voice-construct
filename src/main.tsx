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
  elapsed: number
  duration: number
  recording?: Recording
  error?: string
}

const maxLength = 500_000
const numbers = new Intl.NumberFormat()
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const systemTheme = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

function readLocal(key: string) {
  try {
    return localStorage.getItem('phonon-' + key) || ''
  } catch {
    return ''
  }
}

function writeLocal(key: string, value: string) {
  try {
    localStorage.setItem('phonon-' + key, value)
  } catch {
    // The editor and player also work with browser storage disabled.
  }
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + path, { cache: 'no-store', ...options })
  const value = await response.json()
  if (!response.ok) throw new Error(value.error || 'The local server could not complete the request.')
  return value
}

function clock(value: number) {
