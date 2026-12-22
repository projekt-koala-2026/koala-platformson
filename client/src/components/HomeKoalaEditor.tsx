import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier } from "../hooks/useFeedbackState";
import type { ApiStaticPage } from "../types/models";
import {
    defaultHomeKoalaSrc,
    homePageKoalaPath,
    homePageName,
    homePageWithKoala,
} from "../utils/apiAdapters";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, resolveApiAssetUrl } from "../utils/apiFetcher";
import Button from "./Button";
import ImagePicker from "./ImagePicker";
import KoalaIllustration from "./KoalaIllustration";
import Modal from "./Modal";

export default function HomeKoalaEditor({ onClose }: { onClose: () => void }) {
    const navigate = useNavigate();
    const notifySuccess = useFeedbackNotifier<string>("success");
    const [page, setPage] = useState<ApiStaticPage | null>(null);
    const [path, setPath] = useState<string | null>(null);
    const [title, setTitle] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiStaticPage>(
            apiEndpoints.staticPages,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (!active) return;
            const home = data?.find((item) => item.name === homePageName);
            if (home) {
                setPage(home);
                setPath(homePageKoalaPath(home));
            } else setError("Nie udało się pobrać ustawień strony głównej.");
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate]);

    const save = async () => {
        if (!page || saving || path === homePageKoalaPath(page)) return;
        setSaving(true);
        setError("");
        const { data, error } = await apiRequestResult<ApiStaticPage>(
            `${apiEndpoints.staticPages}/${page.id}`,
            { contentJson: homePageWithKoala(page, path), version: page.version },
            "PUT",
            navigate
        );
        setSaving(false);
        if (!data) {
            setError(error?.message ?? "Nie udało się zapisać ilustracji.");
            return;
        }
        notifySuccess("Zapisano ilustrację strony głównej.");
        onClose();
    };

    return (
        <Modal
            isOpen
            onClose={() => {
                if (!saving) onClose();
            }}
            title="Ilustracja strony głównej"
            maxWidth="xl"
            footer={
                <div className="flex flex-wrap justify-end gap-3">
                    <Button variant="secondary" text="Anuluj" onClick={onClose} disabled={saving} />
                    <Button
                        text={saving ? "Zapisywanie…" : "Zapisz ilustrację"}
                        onClick={() => void save()}
                        disabled={!page || saving || path === homePageKoalaPath(page)}
                    />
                </div>
            }
        >
            {loading && <p role="status">Ładowanie ustawień…</p>}
            {error && (
                <p role="alert" className="app-status-danger mb-4 rounded-xl border p-3">
                    {error}
                </p>
            )}
            {page && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-4">
                        <KoalaIllustration
                            src={path ? resolveApiAssetUrl(path) : defaultHomeKoalaSrc}
                            fallbackSrc={defaultHomeKoalaSrc}
                        />
                        <div className="space-y-2">
                            <p className="break-words text-sm text-ink">
                                {path ? title || "Ilustracja z biblioteki" : "Domyślna ilustracja"}
                            </p>
                            {path && (
                                <Button
                                    variant="secondary"
                                    text="Przywróć domyślną"
                                    onClick={() => setPath(null)}
                                    disabled={saving}
                                />
                            )}
                        </div>
                    </div>
                    <ImagePicker
                        navigate={navigate}
                        disabled={saving}
                        onSelect={(image) => {
                            setPath(image.filePath);
                            setTitle(image.title);
                        }}
                    />
                </div>
            )}
        </Modal>
    );
}
