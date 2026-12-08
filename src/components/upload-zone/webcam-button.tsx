"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";

interface WebcamProps {
    disabled: boolean;
    onSelect: (file: File) => void;
}

export function WebcamButton({ disabled, onSelect }: WebcamProps) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button type="button" variant="outline" disabled={disabled}
                    className="hidden [@media(any-pointer:fine)]:inline-flex [@media(pointer:none)]:inline-flex">
                    <Camera aria-hidden="true" />{t.upload.webcam.open}
                </Button>
            </DialogTrigger>
            {open && <DialogContent className="max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t.upload.webcam.title}</DialogTitle>
                    <DialogDescription>{t.upload.webcam.hint}</DialogDescription>
                </DialogHeader>
                <CameraSession onSelect={file => { setOpen(false); onSelect(file); }} />
            </DialogContent>}
        </Dialog>
    );
}

type CameraError = "denied" | "missing" | "busy" | "unavailable" | "insecure" | "failed";

function CameraSession({ onSelect }: Pick<WebcamProps, "onSelect">) {
    const { t } = useLanguage();
    const labels = t.upload.webcam;
    const [error, setError] = useState<CameraError | null>(null);
    const [ready, setReady] = useState(false);
    const [photo, setPhoto] = useState<File | null>(null);
    const [attempt, setAttempt] = useState(0);
    const video = useRef<HTMLVideoElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        if (photo || error) return;
        const player = video.current;
        let active = true;
        let stream: MediaStream | undefined;
        const stop = () => stream?.getTracks().forEach(track => track.stop());
        const fail = (reason: CameraError) => {
            stop();
            if (active) { setReady(false); setError(reason); }
        };
        async function open() {
            if (!window.isSecureContext) return fail("insecure");
            if (!navigator.mediaDevices?.getUserMedia || !player) return fail("unavailable");
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
                });
                // 权限弹窗可能在用户关闭拍照窗口后才返回。
                if (!active) { stop(); return; }
                stream.getVideoTracks()[0]?.addEventListener("ended", () => fail("busy"), { once: true });
                player.srcObject = stream;
                await player.play();
            } catch (cause) {
                const name = cause instanceof DOMException ? cause.name : "";
                fail(name === "NotAllowedError" ? "denied" : name === "NotFoundError" ? "missing"
                    : name === "NotReadableError" ? "busy" : "failed");
            }
        }
        void open();
        return () => { active = false; stop(); if (player) player.srcObject = null; };
    }, [photo, error, attempt]);

    function snap() {
        const player = video.current;
        const frame = canvas.current;
        if (!player || !frame || !player.videoWidth || !player.videoHeight) return;
        try {
            frame.width = player.videoWidth;
            frame.height = player.videoHeight;
            const ctx = frame.getContext("2d");
            if (!ctx) throw new Error();
            ctx.drawImage(player, 0, 0);
            setReady(false);
            frame.toBlob(blob => {
                if (canvas.current !== frame) return;
                if (!blob) { setError("failed"); return; }
                setPhoto(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }));
            }, "image/jpeg", 0.95);
        } catch {
            setError("failed");
        }
    }
    function restart() {
        setError(null);
        setReady(false);
        setPhoto(null);
        setAttempt(n => n + 1);
    }
    return <>
        {error && <p role="alert">{labels[error]}</p>}
        <video ref={video} muted playsInline hidden={!!photo || !!error} aria-label={labels.title}
            className="max-h-[55vh] w-full rounded-lg bg-black object-contain"
            onLoadedData={() => setReady(true)} />
        <canvas ref={canvas} hidden={!photo} aria-label={labels.preview} role="img"
            className="max-h-[55vh] w-full rounded-lg object-contain" />
        <DialogFooter>
            {photo ? <>
                <Button type="button" variant="outline" onClick={restart}>{labels.retake}</Button>
                <Button type="button" onClick={() => onSelect(photo)}>{labels.use}</Button>
            </> : error
                ? <Button type="button" variant="outline" onClick={restart}>{labels.retry}</Button>
                : <Button type="button" disabled={!ready} onClick={snap}>{labels.snap}</Button>}
        </DialogFooter>
    </>;
}
