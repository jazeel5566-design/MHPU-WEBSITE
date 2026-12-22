import { requireAccess } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { EventForm } from "@/components/editorial/forms";
import { inviteOptions } from "@/lib/event-invites";
import { smsReady } from "@/lib/sms";

export default async function NewEvent() {
  await requireAccess("publish", "/editorial");
  const options = await inviteOptions();
  return (
    <div>
      <PageHeader title="New event" />
      <EventForm options={options} sms={await smsReady()} e={{ title: "", titleDv: null, description: "", startsAt: "", endsAt: null, location: "", isOnline: false, type: "MEETING", visibility: "PUBLIC", capacity: null, cpdHours: null, published: true }} />
    </div>
  );
}
