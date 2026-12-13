import { ExampleTabs } from "../_components/ExampleTabs"
import { ParticlesDemo } from "./_components/ParticlesDemo"
import { WavesDemo } from "./_components/WavesDemo"

export default function ParticlesPage() {
  return (
    <ExampleTabs
      tabs={[
        { value: "particles", label: "粒子背景", content: <ParticlesDemo /> },
        { value: "waves", label: "粒子波浪", content: <WavesDemo /> }
      ]}
    />
  )
}
