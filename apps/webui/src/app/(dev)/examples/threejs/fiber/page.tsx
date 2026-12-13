import DevelopmentComparison from "../_components/DevelopmentComparison"
import { ExampleTabs } from "../_components/ExampleTabs"
import R3fPrincipleDemo from "../_components/R3fPrincipleDemo"

export default function FiberPage() {
  return (
    <ExampleTabs
      tabs={[
        { value: "comparison", label: "开发方式对比", content: <DevelopmentComparison /> },
        { value: "principle", label: "原理演示", content: <R3fPrincipleDemo /> }
      ]}
    />
  )
}
