import { T, useGT } from "gt-react-native";
import { SettingsLegalDocumentRouteScreen } from "./components/SettingsLegalDocumentRouteScreen";
import { AppText } from "../../components/ui/AppText";
import { SettingsScreen } from "./components/SettingsScreen";
import { LEGAL_URL } from "./lib/legal-document-url";

export function SettingsLegalRouteScreen() {
  const gt = useGT();
  if (!LEGAL_URL)
    return (
      <SettingsScreen title={gt("Legal", { $context: "legal documents page title" })}>
        <AppText className="m-5 text-base text-foreground">
          <T>
            Poseidon is a personal edition distributed under the MIT license. Open Settings →
            Open-source licenses for dependency notices.
          </T>
        </AppText>
      </SettingsScreen>
    );
  return (
    <SettingsLegalDocumentRouteScreen
      documentName={gt("Legal", { $context: "legal documents page title" })}
      documentUrl={LEGAL_URL}
    />
  );
}
