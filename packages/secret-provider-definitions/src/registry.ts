import { makeSecretProviderDefinitionRegistry } from "@poseidon/secret-provider-core/shared/definition";
import * as OnePassword from "@poseidon/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
