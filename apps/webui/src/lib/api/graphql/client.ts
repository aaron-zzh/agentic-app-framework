/**
 * GraphQL API 客户端：经 backendClient 发送，复用其认证头、组织/工作区头、401 刷新令牌与网络错误提示。
 * GraphQL 业务错误以 HTTP 200 + errors[] 返回，这里转为 ApiError 抛出。
 *
 * @example
 * const data = await graphqlRequest<{ sdocDoc: SdocDocNode | null }>(QUERY, { ref: uid })
 *
 * @author AaronZZH & Kiro
 */

import { API_ORIGIN } from "../config"
import { ApiError } from "../errors"
import { backendClient } from "../rest/backend-client"
import type { GraphqlResponse } from "../types"

/** GraphQL 端点挂在服务根地址下，不在 /api 前缀内；绝对地址使 axios 忽略 baseURL */
export const GRAPHQL_URL = `${API_ORIGIN}/graphql`

export async function graphqlRequest<T>(
  query: string,
  variables?: Record<string, unknown>
): Promise<T> {
  const response = await backendClient.post<GraphqlResponse<T>>(GRAPHQL_URL, { query, variables })
  const { data, errors } = response.data
  if (errors?.length) {
    throw new ApiError(0, errors.map((error) => error.message).join("; "), errors)
  }
  if (!data) {
    throw new ApiError(0, "GraphQL 响应缺少 data")
  }
  return data
}
