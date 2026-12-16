# Amazon Bedrock as an AI provider

Status: ready-for-human
Issue: [#821](https://github.com/norish-recipes/norish/issues/821)

Amazon Bedrock is offered as an AI provider for text and vision, authenticated with a Bedrock API key (a bearer token) in the existing API key field. No AWS credentials, SigV4 signing or AWS SDK are involved: `@ai-sdk/amazon-bedrock` sends the key as `Authorization: Bearer`.

## Scope

- `bedrock` in `AIProviderSchema`, built in `createModelsFromConfig` with `createAmazonBedrock({ apiKey, baseURL })`.
- The region comes from the optional endpoint, a Bedrock Runtime URL such as `https://bedrock-runtime.eu-west-1.amazonaws.com`, the way Azure's optional resource URL works. Empty means `us-east-1`. A Bedrock API key is not tied to a region, and the `global.` inference profiles route across regions from there, so most servers need no endpoint. The rules live once, in `ai/runtime/endpoints.ts` (`bedrockRegion`, `normalizeBedrockRuntimeEndpoint`, `bedrockControlPlaneEndpoint`), shared by the runtime, the model listing and the connection test (#537).
- Model listing merges the region's on-demand text foundation models with its system-defined inference profiles for text models. Newer models (recent Claude models among them) answer only through a profile, so a foundation-model list alone would leave out the models most worth picking. Vision follows the foundation model's `IMAGE` input modality.
- The connection test asks for the same foundation-model list.
- Out of scope: Image Generation (Nova Canvas) and transcription. `ImageGenerationProviderSchema` keeps Bedrock out; ADR-0024's provider list is unchanged.

## Acceptance

- [x] A request goes to `bedrock-runtime.<region>.amazonaws.com/model/<id>/converse` with the key as a bearer token and no SigV4 headers.
- [x] The model list holds on-demand models and the inference profiles of text models; legacy models, profile-only foundation IDs and image-model profiles are left out; a refused key is a `ModelListingError`, not an empty list.
- [x] The connection test and the listing ask the control plane in the endpoint's region.
- [x] Admin form: provider option, optional Bedrock endpoint field, labels in every locale.
- [x] Docs (`configuration/ai-provider.md#amazon-bedrock`) and the 0.29.0 release notes.
- [ ] Screenshot of the Bedrock settings for the docs.
- [x] Verified against a real Bedrock account on a self-hosted instance: model list, connection test and AI imports.

## Comments
