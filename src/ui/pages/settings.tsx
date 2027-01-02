import { Card } from "@astryxdesign/core/Card";
import { KeyIcon } from "@heroicons/react/24/outline";
import { CopyField, PageHeader, SettingsSection } from "@sphr2k/app-kit/react";
import { client } from "../api.js";

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsSection
        title="Other clients"
        icon={<KeyIcon />}
        description="Browser extensions and apps for linkding sign in with this token."
      >
        <Card padding={5}>
          <CopyField label="API token" value={async () => (await client.apiToken()).token} />
        </Card>
      </SettingsSection>
    </>
  );
}
