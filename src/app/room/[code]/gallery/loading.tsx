import { CaptureGalleryLoading } from '@/components/gallery/capture-gallery'
import styles from '@/components/gallery/capture-gallery.module.css'

export default function GalleryLoading() {
  return <main className={styles.surface}><div className={styles.container}><CaptureGalleryLoading /></div></main>
}
