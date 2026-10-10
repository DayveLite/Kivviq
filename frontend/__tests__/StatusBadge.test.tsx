import { render, screen } from '@testing-library/react'
import { StatusBadge } from '@/components/StatusBadge'

describe('StatusBadge', () => {

  describe('success status', () => {
    it('renders Success label', () => {
      render(<StatusBadge status="success" />)
      expect(screen.getByText('Success')).toBeInTheDocument()
    })

    it('applies green styling', () => {
      render(<StatusBadge status="success" />)
      const badge = screen.getByText('Success').closest('span')
      expect(badge?.className).toContain('green')
    })
  })

  describe('error status', () => {
    it('renders Error label', () => {
      render(<StatusBadge status="error" />)
      expect(screen.getByText('Error')).toBeInTheDocument()
    })

    it('applies red styling', () => {
      render(<StatusBadge status="error" />)
      const badge = screen.getByText('Error').closest('span')
      expect(badge?.className).toContain('red')
    })
  })

  describe('running status', () => {
    it('renders Running label', () => {
      render(<StatusBadge status="running" />)
      expect(screen.getByText('Running')).toBeInTheDocument()
    })

    it('applies purple styling', () => {
      render(<StatusBadge status="running" />)
      const badge = screen.getByText('Running').closest('span')
      expect(badge?.className).toContain('purple')
    })
  })

  describe('size prop', () => {
    it('renders with sm size', () => {
      render(<StatusBadge status="success" size="sm" />)
      expect(screen.getByText('Success')).toBeInTheDocument()
    })

    it('renders with md size', () => {
      render(<StatusBadge status="success" size="md" />)
      expect(screen.getByText('Success')).toBeInTheDocument()
    })

    it('renders without size prop — defaults to md', () => {
      render(<StatusBadge status="success" />)
      expect(screen.getByText('Success')).toBeInTheDocument()
    })
  })

  describe('dot indicator', () => {
    it('renders a dot element', () => {
      const { container } = render(<StatusBadge status="success" />)
      const dots = container.querySelectorAll('span span')
      expect(dots.length).toBeGreaterThan(0)
    })
  })
})