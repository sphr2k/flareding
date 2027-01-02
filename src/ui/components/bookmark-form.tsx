import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "@sphr2k/app-kit/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { BookmarkDTO } from "../../contract/schemas.js";
import { api, refreshBookmarks } from "../api.js";
import { TagInput } from "./tags.js";

const isWebAddress = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);

/** Adds a bookmark, or changes the given one. */
export function BookmarkForm({
  bookmark,
  onClose,
}: {
  bookmark?: BookmarkDTO;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(bookmark?.url ?? "");
  const [title, setTitle] = useState(bookmark?.title ?? "");
  const [tags, setTags] = useState(bookmark?.tag_names ?? []);
  const [typedTag, setTypedTag] = useState("");
  const [description, setDescription] = useState(bookmark?.description ?? "");
  const [notes, setNotes] = useState(bookmark?.notes ?? "");
  const create = useMutation(api.bookmarks.create.mutationOptions(refreshBookmarks));
  const update = useMutation(api.bookmarks.update.mutationOptions(refreshBookmarks));
  const { error, isPending } = bookmark ? update : create;

  const save = () => {
    const input = {
      url: url.trim(),
      title: title.trim(),
      description,
      notes,
      // A tag counts without Enter, too.
      tag_names: [...new Set([...tags, typedTag.trim()].filter(Boolean))],
    };
    if (bookmark) update.mutate({ id: bookmark.id, ...input }, { onSuccess: onClose });
    else create.mutate(input, { onSuccess: onClose });
  };
  return (
    <FormDialog
      title={bookmark ? "Edit bookmark" : "Add bookmark"}
      submitLabel="Save"
      isOpen
      onOpenChange={(isOpen) => isOpen || onClose()}
      canSubmit={isWebAddress(url.trim())}
      isPending={isPending}
      error={error}
      onSubmit={save}
    >
      <TextInput
        label="Address"
        type="url"
        width="100%"
        isRequired
        hasAutoFocus={!bookmark}
        value={url}
        onChange={setUrl}
      />
      <TextInput
        label="Title"
        width="100%"
        description={bookmark ? undefined : "Without one, the title of the website is used."}
        value={title}
        onChange={setTitle}
      />
      <TagInput
        label="Tags"
        canCreate
        value={tags}
        onChange={setTags}
        onChangeQuery={setTypedTag}
      />
      <TextArea label="Description" width="100%" value={description} onChange={setDescription} />
      <TextArea label="Notes" width="100%" value={notes} onChange={setNotes} />
    </FormDialog>
  );
}
