import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Grid } from "@astryxdesign/core/Grid";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { ArrowTopRightOnSquareIcon, EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { MasterDetail, SiteIcon, siteHue } from "@sphr2k/app-kit/react";
import { useState } from "react";
import type { BookmarkDTO } from "../../contract/schemas.js";
import { normalizeSiteHost } from "../../shared/site-host.js";
import { extractAccent } from "../lib/favicon-accent.js";
import { Tags } from "./tags.js";

export interface BookmarkActions {
  onView: (bookmark: BookmarkDTO) => void;
  onPickTag: (tag: string) => void;
  onEdit: (bookmark: BookmarkDTO) => void;
  onToggleRead: (bookmark: BookmarkDTO) => void;
  onToggleArchive: (bookmark: BookmarkDTO) => void;
  onDelete: (bookmark: BookmarkDTO) => void;
}
export interface ViewProps {
  bookmarks: BookmarkDTO[];
  actions: BookmarkActions;
}

export const nameOf = ({ title, url }: BookmarkDTO) => title || url;

/** What a bookmark shows of its site. Imported addresses are not always those of a website. */
function siteOf(url: string) {
  const host = normalizeSiteHost(url);
  return {
    host: host ?? (URL.canParse(url) && new URL(url).hostname) ?? url,
    icon: host && `/icons/${host}`,
  };
}

const known = new Map<string, number | null>();
/** The main hue of a site's icon, or null for an icon without color. */
function iconAccent(host: string, image: HTMLImageElement): number | null {
  const cached = known.get(host);
  if (cached !== undefined) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, 16, 16);
  const accent = extractAccent(context.getImageData(0, 0, 16, 16).data);
  known.set(host, accent);
  return accent;
}

function Icon({
  url,
  size,
  onAccent,
}: {
  url: string;
  size?: number;
  onAccent?: (hue: number | null) => void;
}) {
  const { host, icon } = siteOf(url);
  return (
    <SiteIcon
      host={host || url}
      src={icon}
      size={size}
      onLoad={onAccent && ((image) => onAccent(iconAccent(host || url, image)))}
    />
  );
}

function OpenButton({ bookmark }: { bookmark: BookmarkDTO }) {
  return (
    <IconButton
      as="a"
      href={bookmark.url}
      target="_blank"
      rel="noreferrer"
      size="sm"
      variant="ghost"
      label={`Open ${nameOf(bookmark)}`}
      icon={<ArrowTopRightOnSquareIcon width={16} />}
    />
  );
}

/** The title shows the bookmark, the button next to it opens the website. */
function Title({ bookmark, actions }: { bookmark: BookmarkDTO; actions: BookmarkActions }) {
  return (
    <HStack align="start" gap={1} className="bookmark-title">
      <Text as="div" size="lg" maxLines={3} className="bookmark-text">
        <Link color="primary" weight="semibold" onClick={() => actions.onView(bookmark)}>
          {nameOf(bookmark)}
        </Link>
      </Text>
      <OpenButton bookmark={bookmark} />
    </HStack>
  );
}

function ActionMenu({ bookmark, actions }: { bookmark: BookmarkDTO; actions: BookmarkActions }) {
  return (
    <DropdownMenu
      button={{
        label: `Actions for ${nameOf(bookmark)}`,
        variant: "ghost",
        isIconOnly: true,
        icon: <EllipsisHorizontalIcon width={20} />,
      }}
      alignment="end"
      items={[
        { label: "Edit", onClick: () => actions.onEdit(bookmark) },
        {
          label: bookmark.unread ? "Mark as read" : "Move to inbox",
          onClick: () => actions.onToggleRead(bookmark),
        },
        {
          label: bookmark.is_archived ? "Restore" : "Archive",
          onClick: () => actions.onToggleArchive(bookmark),
        },
        { type: "divider" },
        { label: "Delete…", variant: "destructive", onClick: () => actions.onDelete(bookmark) },
      ]}
    />
  );
}

function BookmarkCard({ bookmark, actions }: { bookmark: BookmarkDTO; actions: BookmarkActions }) {
  const { host } = siteOf(bookmark.url);
  const [accent, setAccent] = useState<number | null>(siteHue(host || bookmark.url));
  return (
    <Card
      padding={5}
      className="bookmark-card"
      style={
        accent === null
          ? undefined
          : {
              backgroundImage: `linear-gradient(135deg, hsl(${accent} 35% 60% / 0.07), transparent)`,
            }
      }
    >
      <HStack justify="between" align="center" gap={2}>
        <HStack align="center" gap={2} className="bookmark-site">
          <Icon url={bookmark.url} onAccent={setAccent} />
          <Text color="secondary">{host}</Text>
        </HStack>
        <ActionMenu bookmark={bookmark} actions={actions} />
      </HStack>
      <Title bookmark={bookmark} actions={actions} />
      {bookmark.description && (
        <Text as="p" display="block" color="secondary" maxLines={2} className="bookmark-text">
          {bookmark.description}
        </Text>
      )}
      <Tags names={bookmark.tag_names} isSingleLine onPick={actions.onPickTag} />
    </Card>
  );
}

export function CardsView({ bookmarks, actions }: ViewProps) {
  return (
    <Grid columns={{ minWidth: 290, max: 3, repeat: "fill" }} gap={4} role="list">
      {bookmarks.map((bookmark) => (
        <div key={bookmark.id} role="listitem">
          <BookmarkCard bookmark={bookmark} actions={actions} />
        </div>
      ))}
    </Grid>
  );
}

export function ListView({ bookmarks, actions }: ViewProps) {
  const isPhone = useMediaQuery("(max-width: 740px)");
  return (
    <Card padding={3}>
      <List hasDividers>
        {bookmarks.map((bookmark) => (
          <ListItem
            key={bookmark.id}
            startContent={<Icon url={bookmark.url} />}
            label={<Title bookmark={bookmark} actions={actions} />}
            description={bookmark.description || siteOf(bookmark.url).host}
            endContent={
              <HStack align="center" gap={3}>
                {!isPhone && (
                  <div className="list-tags">
                    <Tags names={bookmark.tag_names} isSingleLine onPick={actions.onPickTag} />
                  </div>
                )}
                <ActionMenu bookmark={bookmark} actions={actions} />
              </HStack>
            }
          />
        ))}
      </List>
    </Card>
  );
}

export function DetailsView({ bookmarks, actions }: ViewProps) {
  const [selected, select] = useState<number>();
  const shown = bookmarks.find(({ id }) => id === selected) ?? bookmarks[0];
  return (
    <MasterDetail
      master={
        <Card padding={3} className="bookmark-master">
          <List hasDividers>
            {bookmarks.map((bookmark) => (
              <ListItem
                key={bookmark.id}
                startContent={<Icon url={bookmark.url} />}
                label={nameOf(bookmark)}
                description={siteOf(bookmark.url).host}
                isSelected={bookmark === shown}
                onClick={() => select(bookmark.id)}
              />
            ))}
          </List>
        </Card>
      }
      detail={<Details bookmark={shown} actions={actions} />}
    />
  );
}

function Details({ bookmark, actions }: { bookmark: BookmarkDTO; actions: BookmarkActions }) {
  return (
    <Card padding={5}>
      <VStack gap={4} className="bookmark-text">
        <HStack justify="between" align="center" gap={2}>
          <HStack align="center" gap={2} className="bookmark-site">
            <Icon url={bookmark.url} />
            <Text color="secondary">{siteOf(bookmark.url).host}</Text>
          </HStack>
          <ActionMenu bookmark={bookmark} actions={actions} />
        </HStack>
        <HStack align="center" gap={1}>
          <Heading level={2}>{nameOf(bookmark)}</Heading>
          <OpenButton bookmark={bookmark} />
        </HStack>
        <DetailFields bookmark={bookmark} actions={actions} />
      </VStack>
    </Card>
  );
}

/** Shows one bookmark without changing it. */
export function BookmarkDialog({
  bookmark,
  actions,
  onClose,
}: {
  bookmark: BookmarkDTO;
  actions: BookmarkActions;
  onClose: () => void;
}) {
  const close = (isOpen: boolean) => isOpen || onClose();
  return (
    <Dialog isOpen onOpenChange={close} width={560} padding={5}>
      <DialogHeader
        title={nameOf(bookmark)}
        onOpenChange={close}
        endContent={
          <HStack gap={1}>
            <OpenButton bookmark={bookmark} />
            <Button
              label="Edit"
              size="sm"
              variant="secondary"
              onClick={() => {
                onClose();
                actions.onEdit(bookmark);
              }}
            />
          </HStack>
        }
      />
      <VStack gap={4} className="bookmark-text">
        <DetailFields
          bookmark={bookmark}
          actions={{
            ...actions,
            onPickTag: (tag) => {
              onClose();
              actions.onPickTag(tag);
            },
          }}
        />
      </VStack>
    </Dialog>
  );
}

function DetailFields({ bookmark, actions }: { bookmark: BookmarkDTO; actions: BookmarkActions }) {
  return (
    <>
      {bookmark.description && <Text as="p">{bookmark.description}</Text>}
      <Link href={bookmark.url} target="_blank" rel="noreferrer">
        {bookmark.url}
      </Link>
      <Tags names={bookmark.tag_names} onPick={actions.onPickTag} />
      {bookmark.notes && (
        <VStack gap={1}>
          <Heading level={3}>Notes</Heading>
          <Text as="div" className="bookmark-notes">
            {bookmark.notes}
          </Text>
        </VStack>
      )}
      <Text color="secondary">
        Added {new Date(bookmark.date_added).toLocaleDateString("en-US", { dateStyle: "medium" })}
      </Text>
    </>
  );
}
