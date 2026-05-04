import { useState } from 'react'
import { getSpriteUrl, getArtworkUrl } from '@/api/pokeapi'

interface Props {
  nationalId: number
  name: string
  shiny?: boolean
  size?: number
  artwork?: boolean
  className?: string
}

export function PokemonSprite({ nationalId, name, shiny = false, size = 96, artwork = false, className = '' }: Props) {
  const [errored, setErrored] = useState(false)
  const url = artwork ? getArtworkUrl(nationalId, shiny) : getSpriteUrl(nationalId, shiny)
  const fallback = getSpriteUrl(nationalId, false)

  return (
    <img
      src={errored ? fallback : url}
      alt={name}
      width={size}
      height={size}
      onError={() => setErrored(true)}
      className={`object-contain pixelated select-none ${className}`}
      style={{ imageRendering: artwork ? 'auto' : 'pixelated' }}
      draggable={false}
    />
  )
}
