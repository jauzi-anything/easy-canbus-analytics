import { useEffect, useRef, type ReactNode } from "react";
import type { SourceInput } from "../core/events";
import { fromFileList } from "./fileDrop";

/** Hidden file or folder input opened by a button. */
export function FilePickerButton(props: {
  folder?: boolean;
  onFiles: (files: SourceInput[]) => void;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.folder) ref.current?.setAttribute("webkitdirectory", "");
  }, [props.folder]);
  return (
    <>
      <button type="button" className={props.className} onClick={() => ref.current?.click()}>
        {props.children}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        hidden
        accept={props.folder ? undefined : ".dbc,.asc,.zip"}
        onChange={(e) => {
          const files = fromFileList(e.currentTarget.files);
          e.currentTarget.value = "";
          if (files.length) props.onFiles(files);
        }}
      />
    </>
  );
}
