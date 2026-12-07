/**
 * 3D 模型资产实体（slug asset-model）的前端注册：记录级自定义视图与写操作附加处理。
 * 由 sections/entity/view/entity-module-route.tsx 副作用引入，保证注册先于渲染。
 * @author AaronZZH & Kiro
 */

import {
  registerCustomView,
  registerMutationEffect
} from "@/features/entity-engine/lib/component-registry"
import { AssetModelPreviewView } from "./components/AssetModelPreviewView"
import { assetModelMutationEffect } from "./lib/asset-mutation-effect"

registerCustomView("asset-model-preview", AssetModelPreviewView)
registerMutationEffect("asset-model", assetModelMutationEffect)
