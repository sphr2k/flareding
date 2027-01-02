import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { BookmarkDTO } from "../../contract/schemas.js";
import { api, refreshBookmarks } from "../api.js";
import { DetailFields, nameOf, OpenButton } from "./bookmark-views.js";
import { TagInput } from "./tags.js";

const isWebAddress = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);

/**
 * One dialog to read, change and add a bookmark. It keeps its place while it changes from reading to editing, and returns
 * to where the editing began.
 */
export function BookmarkDialog({
  bookmark: initial,
  startsEditing,
  onPickTag,
  onClose,
}: {
  bookmark?: BookmarkDTO;
  startsEditing: boolean;
  onPickTag: (tag: string) => void;
  onClose: () => void;
}) {
  const [bookmark, setBookmark] = useState(initial);
  const [isEditing, setEditing] = useState(startsEditing);
  const wasEdited = useRef(false);
  const close = (isOpen: boolean) => isOpen || onClose();
  const leaveForm = () => {
    if (startsEditing) return onClose();
    wasEdited.current = true;
    setEditing(false);
  };
  return (
    <Dialog
      isOpen
      onOpenChange={close}
      // A click next to the dialog must not discard what somebody typed.
      purpose={isEditing ? "form" : "info"}
      width={560}
      maxHeight="84dvh"
      padding={5}
      className="bookmark-dialog"
    >
      {bookmark && !isEditing ? (
        <>
          <DialogHeader
            title={nameOf(bookmark)}
            onOpenChange={close}
            endContent={
              <HStack gap={1}>
                <OpenButton bookmark={bookmark} />
                <Button
                  // The form is gone, and with it the focus.
                  ref={(button: HTMLElement | null) => {
                    if (wasEdited.current) button?.focus();
                    wasEdited.current = false;
                  }}
                  label="Edit"
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing(true)}
                />
              </HStack>
            }
          />
          <VStack gap={4} className="bookmark-text">
            <DetailFields
              bookmark={bookmark}
              onPickTag={(tag) => {
                onClose();
                onPickTag(tag);
              }}
            />
          </VStack>
        </>
      ) : (
        <>
          <DialogHeader title={bookmark ? "Edit bookmark" : "Add bookmark"} onOpenChange={close} />
          <BookmarkForm
            bookmark={bookmark}
            onCancel={leaveForm}
            onSaved={(saved) => {
              setBookmark(saved);
              leaveForm();
            }}
          />
        </>
      )}
    </Dialog>
  );
}

function BookmarkForm({
  bookmark,
  onCancel,
  onSaved,
}: {
  bookmark?: BookmarkDTO;
  onCancel: () => void;
  onSaved: (bookmark: BookmarkDTO) => void;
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
  const canSave = isWebAddress(url.trim());

  const save = () => {
    const input = {
      url: url.trim(),
      title: title.trim(),
      description,
      notes,
      // A tag counts without Enter, too.
      tag_names: [...new Set([...tags, typedTag.trim()].filter(Boolean))],
    };
    if (bookmark) update.mutate({ id: bookmark.id, ...input }, { onSuccess: onSaved });
    else create.mutate(input, { onSuccess: onSaved });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave && !isPending) save();
      }}
    >
      <VStack gap={4}>
        <TextInput
          label="Title"
          width="100%"
          description={bookmark ? undefined : "Without one, the title of the website is used."}
          hasAutoFocus={!!bookmark}
          value={title}
          onChange={setTitle}
        />
        <TextInput
          label="Address"
          type="url"
          width="100%"
          isRequired
          hasAutoFocus={!bookmark}
          value={url}
          onChange={setUrl}
        />
        <TextArea label="Description" width="100%" value={description} onChange={setDescription} />
        <TagInput
          label="Tags"
          canCreate
          value={tags}
          onChange={setTags}
          onChangeQuery={setTypedTag}
        />
        <TextArea label="Notes" width="100%" value={notes} onChange={setNotes} />
        {error && <Banner role="alert" status="error" title={error.message} />}
        <HStack gap={2} justify="end">
          <Button label="Cancel" variant="ghost" isDisabled={isPending} onClick={onCancel} />
          <Button
            type="submit"
            label="Save"
            variant="primary"
            isLoading={isPending}
            isDisabled={!canSave}
          />
        </HStack>
      </VStack>
    </form>
  );
}
