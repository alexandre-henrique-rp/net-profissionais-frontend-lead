import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { AssistantIntegrationPanel } from "#/features/voice/AssistantIntegrationPanel";
import { ApiError } from "#/lib/api";
import {
	ROLE_LABELS,
	type Session,
	useRemoveAvatar,
	useUploadAvatar,
} from "#/lib/session";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export interface ProfileDialogProps {
	open: boolean;
	session: Session;
	onClose: () => void;
}

/**
 * Modal "Meu Perfil": exibe os dados da conta e permite enviar, pré-visualizar
 * e remover a foto de perfil (avatar).
 */
export function ProfileDialog({ open, session, onClose }: ProfileDialogProps) {
	const uploadAvatar = useUploadAvatar();
	const removeAvatar = useRemoveAvatar();
	const inputRef = useRef<HTMLInputElement>(null);
	const inputId = useId();
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [activeTab, setActiveTab] = useState<"profile" | "assistants">(
		"profile",
	);

	useEffect(() => {
		if (!open) {
			setSelectedFile(null);
			setPreviewUrl(null);
			setError("");
			setNotice("");
			setActiveTab("profile");
		}
	}, [open]);

	useEffect(() => {
		return () => {
			if (previewUrl) {
				URL.revokeObjectURL(previewUrl);
			}
		};
	}, [previewUrl]);

	function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;

		setError("");
		setNotice("");

		if (!ALLOWED_TYPES.has(file.type)) {
			setError("Envie uma imagem PNG, JPEG ou WebP.");
			return;
		}

		if (previewUrl) {
			URL.revokeObjectURL(previewUrl);
		}

		setSelectedFile(file);
		setPreviewUrl(URL.createObjectURL(file));
	}

	function handleSave() {
		if (!selectedFile) return;

		setError("");
		setNotice("");
		uploadAvatar.mutate(selectedFile, {
			onSuccess: () => {
				setSelectedFile(null);
				if (previewUrl) {
					URL.revokeObjectURL(previewUrl);
					setPreviewUrl(null);
				}
				setNotice("Foto de perfil atualizada.");
			},
			onError: (failure) => {
				setError(
					failure instanceof ApiError
						? failure.message
						: "Não foi possível salvar a foto de perfil.",
				);
			},
		});
	}

	function handleRemove() {
		setError("");
		setNotice("");
		removeAvatar.mutate(undefined, {
			onSuccess: () => {
				setSelectedFile(null);
				if (previewUrl) {
					URL.revokeObjectURL(previewUrl);
					setPreviewUrl(null);
				}
				setNotice("Foto removida. Suas iniciais voltaram a ser exibidas.");
			},
			onError: (failure) => {
				setError(
					failure instanceof ApiError
						? failure.message
						: "Não foi possível remover a foto de perfil.",
				);
			},
		});
	}

	const busy = uploadAvatar.isPending || removeAvatar.isPending;
	const displayAvatar = previewUrl ?? session.avatarUrl ?? null;

	return (
		<Dialog
			open={open}
			variant="bottom-sheet"
			title="Meu Perfil"
			description="Gerencie sua foto de perfil e a integração com assistentes de voz (Siri / Ok Google)."
			onClose={onClose}
			className="sm:max-w-[560px]"
		>
			<div className="flex flex-col gap-4">
				<div
					role="tablist"
					aria-label="Seções do perfil"
					className="grid grid-cols-2 gap-1 rounded-lg bg-ink-soft p-1"
				>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "profile"}
						onClick={() => setActiveTab("profile")}
						className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors ${
							activeTab === "profile"
								? "bg-surface text-ink-strong shadow-xs"
								: "text-ink-muted hover:text-ink-strong"
						}`}
					>
						Perfil & Foto
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "assistants"}
						onClick={() => setActiveTab("assistants")}
						className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors ${
							activeTab === "assistants"
								? "bg-surface text-ink-strong shadow-xs"
								: "text-ink-muted hover:text-ink-strong"
						}`}
					>
						Assistentes (Siri / Ok Google)
					</button>
				</div>

				{activeTab === "assistants" ? (
					<AssistantIntegrationPanel />
				) : (
					<div className="flex flex-col gap-5">
						<div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-canvas p-5 text-center sm:flex-row sm:text-left">
							<Avatar
								name={session.name}
								src={displayAvatar}
								tone="brand"
								size="xl"
							/>
							<div className="min-w-0 flex-1">
								<p className="truncate text-base font-bold text-ink-strong">
									{session.name}
								</p>
								<p className="truncate text-xs text-ink-muted">
									{session.email}
								</p>
								<p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
									● {ROLE_LABELS[session.operationalRole]}
								</p>
								<p className="mt-0.5 text-[11px] text-ink-subtle">
									Corporação: {session.tenantName}
								</p>
							</div>
						</div>

						<div className="flex flex-col gap-2">
							<label
								htmlFor={inputId}
								className="text-xs font-bold text-ink-strong"
							>
								Foto de perfil
							</label>
							<input
								ref={inputRef}
								id={inputId}
								type="file"
								accept="image/png,image/jpeg,image/webp"
								aria-label="Selecionar foto de perfil"
								onChange={handleFileChange}
								className="sr-only"
							/>
							<div className="flex flex-wrap gap-2">
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={busy}
									onClick={() => inputRef.current?.click()}
								>
									Escolher foto
								</Button>
								{selectedFile ? (
									<Button
										type="button"
										variant="primary"
										size="sm"
										disabled={busy}
										onClick={handleSave}
									>
										{uploadAvatar.isPending ? "Salvando…" : "Salvar foto"}
									</Button>
								) : null}
								{session.avatarUrl ? (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										disabled={busy}
										className="text-brand-600 hover:bg-brand-50"
										onClick={handleRemove}
									>
										{removeAvatar.isPending ? "Removendo…" : "Remover foto"}
									</Button>
								) : null}
							</div>
							<p className="text-[11px] text-ink-muted">
								Formatos aceitos: PNG, JPEG ou WebP.
							</p>
						</div>

						{error ? (
							<p
								role="alert"
								className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
							>
								{error}
							</p>
						) : null}

						{notice ? (
							<output className="rounded-md border border-success-500 bg-success-50 px-3 py-2 text-xs font-semibold text-success-600">
								{notice}
							</output>
						) : null}
					</div>
				)}

				<div className="flex justify-end border-t border-line pt-3">
					<Button type="button" variant="outline" size="sm" onClick={onClose}>
						Fechar
					</Button>
				</div>
			</div>
		</Dialog>
	);
}
