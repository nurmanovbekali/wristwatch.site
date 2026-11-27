import { motion } from 'framer-motion'

// Sahifa almashganda yengil paydo bo'lish (0.25 s). Kutish yo'q: yangi sahifa darhol ko'rinadi.
export default function PageTransition({ children }) {
  return (
    <motion.main
      id="main"
      tabIndex={-1}
      className="outline-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.25, ease: 'easeOut' } }}
    >
      {children}
    </motion.main>
  )
}
