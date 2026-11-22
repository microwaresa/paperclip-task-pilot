import { createFileRoute } from "@tanstack/react-router";
import { StoreLayout } from "@/components/store/StoreLayout";
import { DriverWorkspace } from "@/components/store/DriverWorkspace";

export const Route = createFileRoute("/_authenticated/driver")({
  head: () => ({ meta: [{ title: "مساحة السائق | سين" }, { name: "robots", content: "noindex" }] }),
  component: () => (
    <StoreLayout>
      <h1 className="text-2xl font-black">مساحة السائق</h1>
      <DriverWorkspace />
    </StoreLayout>
  ),
});
