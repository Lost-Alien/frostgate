import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2, Context } from "aws-lambda";
import { createRuntimeDepsFromEnv, handleHttpRequest } from "./server.js";

const runtimeDeps = createRuntimeDepsFromEnv();

export async function handler(
  event: APIGatewayProxyEventV2,
  context: Context
): Promise<APIGatewayProxyResultV2> {
  const rawBody = event.body
    ? event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body
    : "";

  const query: Record<string, string | undefined> = {};
  if (event.queryStringParameters) {
    for (const [k, v] of Object.entries(event.queryStringParameters)) {
      query[k] = v;
    }
  }

  const headers: Record<string, string | undefined> = {};
  if (event.headers) {
    for (const [k, v] of Object.entries(event.headers)) {
      headers[k] = v;
    }
  }

  const result = await handleHttpRequest(
    {
      method: event.requestContext.http.method,
      path: event.rawPath || "/",
      query,
      headers,
      rawBody,
      awsRequestId: context.awsRequestId,
    },
    runtimeDeps
  );

  return {
    statusCode: result.statusCode,
    headers: result.headers,
    body: result.body,
  };
}
