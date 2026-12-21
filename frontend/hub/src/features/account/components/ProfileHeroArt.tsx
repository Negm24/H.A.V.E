import { useEffect, useRef } from 'react'
import { AutoPharmMark } from '@have/shared/brand'

type Point = { x: number; y: number }
type Particle = Point & {
  homeX: number; homeY: number; phase: number; orbit: number; size: number; color: string
}

const colors = ['#b3a4f0', '#d9d0ff', '#8c7bd8']
const within = (value: number, limit: number) => Math.max(0, Math.min(limit, value))

export function ProfileHeroArt() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const markRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    const context = canvas?.getContext('2d')
    const mark = markRef.current
    if (!canvas || !hero || !context || !mark) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let particles: Particle[] = []
    let width = 0, height = 0, frameId = 0, lastFrame = 0, inView = false
    let pointer: Point | null = null
    const focus: Point = { x: 0.5, y: 0.5 }
    let influence = 0
    let logoTilt = 0, scrollImpulse = 0, lastScrollY = window.scrollY
    let logoTarget: Point | null = null, lastLogoInput = -Infinity, logoInfluence = 0
    const logoFocus: Point = { x: 0.5, y: 0.5 }

    const paint = () => {
      for (const particle of particles) {
        context.fillStyle = particle.color
        context.beginPath()
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
        context.fill()
      }
    }

    const resize = () => {
      width = hero.clientWidth
      height = hero.clientHeight
      const scale = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      const count = Math.min(156, Math.max(32, Math.round(width * height / 1000)))
      particles = Array.from({ length: count }, (_, index) => {
        const x = Math.random() * width
        const y = Math.random() * height
        const alpha = Math.round(62 + Math.random() * 88).toString(16)
        return {
          x, y, homeX: x, homeY: y,
          phase: Math.random() * 2 * Math.PI,
          orbit: 14 + Math.random() * 33,
          size: 0.55 + Math.random() * 1.2,
          color: colors[index % colors.length] + alpha,
        }
      })
      paint()
    }

    const animate = (time: number) => {
      const step = lastFrame ? Math.min(2, (time - lastFrame) / (1000 / 60)) : 1
      lastFrame = time
      const ease = 1 - 0.84 ** step
      influence += ((pointer ? 1 : 0) - influence) * ease
      focus.x += ((pointer?.x ?? 0.5) - focus.x) * ease
      focus.y += ((pointer?.y ?? 0.5) - focus.y) * ease

      const drift = 1 - (pointer ? 0.88 : 0.96) ** step
      for (const particle of particles) {
        // Each dot drifts near its own starting point and returns there after release.
        const wave = time * 0.00075 + particle.phase
        const restX = particle.homeX + Math.sin(wave) * 15
        const restY = particle.homeY + Math.cos(wave * 1.2) * 9
        const angle = time * 0.0024 + particle.phase
        const orbitX = focus.x * width + Math.cos(angle) * particle.orbit
        const orbitY = focus.y * height + Math.sin(angle) * particle.orbit * 0.76
        const goalX = within(restX + (orbitX - restX) * influence, width)
        const goalY = within(restY + (orbitY - restY) * influence, height)
        particle.x += (goalX - particle.x) * drift
        particle.y += (goalY - particle.y) * drift
      }

      context.globalCompositeOperation = 'destination-out'
      context.fillStyle = 'rgba(0, 0, 0, 0.24)'
      context.fillRect(0, 0, width, height)
      context.globalCompositeOperation = 'source-over'
      paint()

      const activeLogoTarget = time - lastLogoInput < 1800 ? logoTarget : null
      const logoEase = 1 - 0.89 ** step
      logoFocus.x += ((activeLogoTarget?.x ?? 0.5) - logoFocus.x) * logoEase
      logoFocus.y += ((activeLogoTarget?.y ?? 0.5) - logoFocus.y) * logoEase
      logoInfluence += ((activeLogoTarget ? 1 : 0) - logoInfluence) * logoEase
      scrollImpulse *= 0.91 ** step
      const dx = logoFocus.x - 0.5
      logoTilt += (dx * 26 + scrollImpulse - logoTilt) * (1 - 0.88 ** step)
      if (logoInfluence > 0.01 || Math.abs(logoTilt) > 0.1) {
        const dy = logoFocus.y - 0.5
        const proximity = Math.max(0, 1 - Math.hypot(dx, dy) * 1.4)
        const x = dx * Math.min(80, width * 0.18)
        const y = dy * 48 + Math.sin(time * 0.0011) * 5 * logoInfluence
        mark.style.transform = `translate(${x}px, ${y}px) rotate(${logoTilt}deg) scale(${1 + logoInfluence * proximity * 0.12})`
        mark.style.opacity = String(0.16 + logoInfluence * proximity * 0.1)
      } else {
        logoTilt = scrollImpulse = 0
        mark.style.removeProperty('transform')
        mark.style.removeProperty('opacity')
      }
      frameId = requestAnimationFrame(animate)
    }

    const clearInput = () => { pointer = null }

    const syncAnimation = () => {
      cancelAnimationFrame(frameId)
      lastFrame = 0
      if (inView && !document.hidden && !reducedMotion.matches) {
        frameId = requestAnimationFrame(animate)
        return
      }
      clearInput()
      influence = 0
      focus.x = focus.y = 0.5
      logoTilt = scrollImpulse = 0
      logoTarget = null
      logoInfluence = 0
      logoFocus.x = logoFocus.y = 0.5
      mark.style.removeProperty('transform')
      mark.style.removeProperty('opacity')
      if (reducedMotion.matches) resize()
    }

    const followPoint = (clientX: number, clientY: number) => {
      if (!inView || reducedMotion.matches) return
      const bounds = hero.getBoundingClientRect()
      const x = (clientX - bounds.left) / bounds.width
      const y = (clientY - bounds.top) / bounds.height
      pointer = x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null
    }

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') followPoint(event.clientX, event.clientY)
    }
    const touch = (event: TouchEvent) => {
      const contact = event.touches[0]
      if (contact) followPoint(contact.clientX, contact.clientY)
      else clearInput()
    }
    const moveLogo = (clientX: number, clientY: number) => {
      if (!inView || reducedMotion.matches) return
      const bounds = hero.getBoundingClientRect()
      const x = (clientX - bounds.left) / bounds.width
      const y = (clientY - bounds.top) / bounds.height
      logoTarget = x >= 0 && x <= 1 && y >= 0 && y <= 1
        ? { x, y }
        : { x: within(clientX / window.innerWidth, 1), y: within(clientY / window.innerHeight, 1) }
      lastLogoInput = performance.now()
    }
    const logoPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') moveLogo(event.clientX, event.clientY)
    }
    const logoTouch = (event: TouchEvent) => {
      const contact = event.touches[0]
      if (contact) moveLogo(contact.clientX, contact.clientY)
      else logoTarget = null
    }
    const scroll = () => {
      const y = window.scrollY
      if (inView && !reducedMotion.matches) {
        // A short rotational impulse keeps the watermark anchored as the page scrolls.
        scrollImpulse = Math.max(-10, Math.min(10, scrollImpulse + (y - lastScrollY) * 0.17))
      }
      lastScrollY = y
    }

    resize()
    const sizeObserver = new ResizeObserver(resize)
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      syncAnimation()
    })
    sizeObserver.observe(hero)
    visibilityObserver.observe(hero)
    hero.addEventListener('pointerenter', move, { passive: true })
    hero.addEventListener('pointermove', move, { passive: true })
    hero.addEventListener('pointerleave', clearInput)
    hero.addEventListener('touchstart', touch, { passive: true })
    hero.addEventListener('touchmove', touch, { passive: true })
    hero.addEventListener('touchend', touch, { passive: true })
    hero.addEventListener('touchcancel', clearInput)
    window.addEventListener('pointermove', logoPointer, { passive: true })
    window.addEventListener('touchstart', logoTouch, { passive: true })
    window.addEventListener('touchmove', logoTouch, { passive: true })
    window.addEventListener('touchend', logoTouch, { passive: true })
    window.addEventListener('touchcancel', logoTouch, { passive: true })
    window.addEventListener('scroll', scroll, { passive: true })
    document.addEventListener('visibilitychange', syncAnimation)
    reducedMotion.addEventListener('change', syncAnimation)
    return () => {
      cancelAnimationFrame(frameId)
      sizeObserver.disconnect()
      visibilityObserver.disconnect()
      hero.removeEventListener('pointerenter', move)
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', clearInput)
      hero.removeEventListener('touchstart', touch)
      hero.removeEventListener('touchmove', touch)
      hero.removeEventListener('touchend', touch)
      hero.removeEventListener('touchcancel', clearInput)
      window.removeEventListener('pointermove', logoPointer)
      window.removeEventListener('touchstart', logoTouch)
      window.removeEventListener('touchmove', logoTouch)
      window.removeEventListener('touchend', logoTouch)
      window.removeEventListener('touchcancel', logoTouch)
      window.removeEventListener('scroll', scroll)
      document.removeEventListener('visibilitychange', syncAnimation)
      reducedMotion.removeEventListener('change', syncAnimation)
    }
  }, [])

  return <>
    <canvas className="hub-profile-particles" ref={canvasRef} aria-hidden="true" />
    <div className="hub-profile-watermark" ref={markRef} aria-hidden="true">
      <AutoPharmMark theme="dark" size={260} title="" />
    </div>
  </>
}
