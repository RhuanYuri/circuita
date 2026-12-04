import { useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../contexts/AuthContext";

const LOCATION_LABELS = {
  LAB_ELETRONICA: "Laboratório de Eletrônica",
  GEAD: "GEAD",
};

function EquipmentRequests() {
  const { token, user } = useAuth();
  const [searchParams] = useSearchParams();

  const [requests, setRequests] = useState([]);
  const [equipments, setEquipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [locationFilter, setLocationFilter] = useState("");

  const [formData, setFormData] = useState({
    equipment_id: "",
    requested_quantity: 1,
    justification: "",
  });

  // Modal para aprovação / rejeição com justificativa pelo gestor (RF06)
  const [validationModal, setValidationModal] = useState({
    isOpen: false,
    requestId: null,
    status: "", // "APROVADA" ou "REJEITADA"
    justification: "",
    submitting: false,
    error: "",
  });

  // Modal para visualização da Trilha de Auditoria (RF10)
  const [auditModal, setAuditModal] = useState({
    isOpen: false,
    requestId: null,
    loading: false,
    history: [],
    error: "",
  });

  const justificationInputRef = useRef(null);

  async function fetchRequests() {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("/equipment-requests/", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setRequests(response.data);
    } catch (err) {
      console.error("Erro ao buscar solicitações de equipamento:", err);
      setError(
        err?.response?.data?.detail ||
          "Não foi possível carregar as solicitações de equipamento."
      );
    } finally {
      setLoading(false);
    }
  }

  async function fetchEquipments() {
    try {
      const response = await api.get("/equipments/", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setEquipments(response.data);
    } catch (err) {
      console.error("Erro ao buscar equipamentos:", err);
    }
  }

  useEffect(() => {
    if (token) {
      fetchRequests();
      fetchEquipments();
    }
  }, [token]);

  useEffect(() => {
    const equipmentIdFromUrl = searchParams.get("equipment_id");

    if (equipmentIdFromUrl) {
      setFormData((prev) => ({
        ...prev,
        equipment_id: Number(equipmentIdFromUrl),
      }));

      setShowForm(true);
    }
  }, [searchParams]);

  // Foco acessível ao abrir o modal de justificativa
  useEffect(() => {
    if (validationModal.isOpen && justificationInputRef.current) {
      justificationInputRef.current.focus();
    }
  }, [validationModal.isOpen]);

  // Fechar modais ao pressionar 'Escape' (acessibilidade via teclado)
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        if (validationModal.isOpen) {
          setValidationModal((prev) => ({ ...prev, isOpen: false }));
        }
        if (auditModal.isOpen) {
          setAuditModal((prev) => ({ ...prev, isOpen: false }));
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [validationModal.isOpen, auditModal.isOpen]);

  function handleChange(event) {
    const { name, value } = event.target;

    setFormData((prev) => ({
      ...prev,
      [name]:
        name === "equipment_id" || name === "requested_quantity"
          ? Number(value)
          : value,
    }));
  }

  const selectedEquipment = equipments.find(
    (equipment) => equipment.id === Number(formData.equipment_id)
  );

  const isStockInsufficient =
    selectedEquipment &&
    Number(formData.requested_quantity) > Number(selectedEquipment.quantity || 0);

  const isStockZero =
    selectedEquipment && Number(selectedEquipment.quantity || 0) <= 0;

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!formData.equipment_id) {
      setFormError("Selecione um equipamento.");
      return;
    }

    if (!formData.requested_quantity || formData.requested_quantity < 1) {
      setFormError("A quantidade solicitada deve ser no mínimo 1 unidade.");
      return;
    }

    if (isStockInsufficient) {
      setFormError(
        `Quantidade indisponível. Estoque atual: ${selectedEquipment.quantity} unidade(s).`
      );
      return;
    }

    if (!formData.justification.trim()) {
      setFormError("Por favor, informe a justificativa da solicitação.");
      return;
    }

    try {
      setSubmitting(true);

      await api.post("/equipment-requests/", formData, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setFormData({
        equipment_id: "",
        requested_quantity: 1,
        justification: "",
      });

      setShowForm(false);
      await fetchRequests();
      await fetchEquipments();
    } catch (err) {
      console.error("Erro ao criar solicitação de equipamento:", err);
      setFormError(
        err?.response?.data?.detail || "Não foi possível criar a solicitação."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(requestId) {
    if (!window.confirm("Deseja realmente cancelar esta solicitação?")) {
      return;
    }

    try {
      await api.patch(
        `/equipment-requests/${requestId}/cancel`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await fetchRequests();
    } catch (err) {
      console.error("Erro ao cancelar solicitação:", err);
      alert(
        err?.response?.data?.detail ||
          "Não foi possível cancelar a solicitação."
      );
    }
  }

  function openValidationModal(requestId, status) {
    setValidationModal({
      isOpen: true,
      requestId,
      status,
      justification: "",
      submitting: false,
      error: "",
    });
  }

  async function handleConfirmValidation(e) {
    e.preventDefault();
    const { requestId, status, justification } = validationModal;

    if (status === "REJEITADA" && !justification.trim()) {
      setValidationModal((prev) => ({
        ...prev,
        error: "A justificativa é obrigatória ao rejeitar uma solicitação.",
      }));
      return;
    }

    try {
      setValidationModal((prev) => ({ ...prev, submitting: true, error: "" }));

      if (status === "APROVADA") {
        await api.post(
          `/equipment-requests/${requestId}/approve`,
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
      } else {
        await api.post(
          `/equipment-requests/${requestId}/reject`,
          {
            justification: justification.trim(),
          },
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
      }

      setValidationModal({
        isOpen: false,
        requestId: null,
        status: "",
        justification: "",
        submitting: false,
        error: "",
      });

      await fetchRequests();
      await fetchEquipments();
    } catch (err) {
      console.error("Erro ao validar solicitação:", err);
      setValidationModal((prev) => ({
        ...prev,
        submitting: false,
        error:
          err?.response?.data?.detail ||
          "Não foi possível concluir a validação da solicitação.",
      }));
    }
  }

  async function handleWithdraw(requestId) {
    if (
      !window.confirm(
        "Confirmar a retirada física deste equipamento? O saldo será debitado no estoque."
      )
    ) {
      return;
    }

    try {
      await api.patch(
        `/equipment-requests/${requestId}/withdraw`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await fetchRequests();
      await fetchEquipments();
    } catch (err) {
      console.error("Erro ao confirmar retirada:", err);
      alert(
        err?.response?.data?.detail ||
          "Não foi possível confirmar a retirada física do equipamento."
      );
    }
  }

  // Consultar histórico de auditoria (RF10)
  async function openAuditHistory(requestId) {
    setAuditModal({
      isOpen: true,
      requestId,
      loading: true,
      history: [],
      error: "",
    });

    try {
      const response = await api.get(
        `/equipment-requests/${requestId}/history`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setAuditModal((prev) => ({
        ...prev,
        loading: false,
        history: response.data,
      }));
    } catch (err) {
      console.error("Erro ao obter histórico de auditoria:", err);
      setAuditModal((prev) => ({
        ...prev,
        loading: false,
        error:
          err?.response?.data?.detail ||
          "Não foi possível carregar o histórico de auditoria da solicitação.",
      }));
    }
  }

  function getStatusBadgeClass(status) {
    switch (status) {
      case "APROVADA":
        return "badge badge-success";
      case "RETIRADO":
        return "badge badge-primary";
      case "REJEITADA":
        return "badge badge-danger";
      case "CANCELADA":
        return "badge badge-secondary";
      default:
        return "badge badge-accent";
    }
  }

  function getEquipmentNameById(equipmentId) {
    const equipment = equipments.find((item) => item.id === equipmentId);
    return equipment ? equipment.name : `Equipamento #${equipmentId}`;
  }

  function getEquipmentQuantityById(equipmentId) {
    const equipment = equipments.find((item) => item.id === equipmentId);
    return equipment?.quantity ?? null;
  }

  function getLocationLabel(location) {
    return LOCATION_LABELS[location] || location || "-";
  }

  function formatDateTime(value) {
    if (!value) return "-";
    return new Date(value).toLocaleString("pt-BR");
  }

  const filteredRequests = requests.filter((request) => {
    if (!locationFilter) return true;
    return request.location === locationFilter;
  });

  const canRequest = [
    "ITF",
    "GESTOR_GEAD",
    "GERENTE",
    "COORDENADOR",
    "SUPERVISOR",
    "TECNICO",
    "OPERADOR",
  ].includes(user?.role);

  const canManageEquipmentRequests = ["ITF", "GESTOR_GEAD"].includes(user?.role);

  return (
    <Layout>
      <header style={{ marginBottom: "1.5rem" }}>
        <h1 className="page-title">Solicitações de Equipamentos</h1>
        <p className="page-subtitle">
          Gerenciamento operacional: solicitação com controle de saldo (RF05),
          aprovação pelo gestor (RF06), confirmação de retirada (RF07) e trilha
          de auditoria de status (RF10).
        </p>
      </header>

      {/* Barra de Filtro de Localização */}
      <nav
        aria-label="Filtro por localização"
        style={{
          display: "flex",
          gap: "0.75rem",
          flexWrap: "wrap",
          marginBottom: "1rem",
        }}
      >
        <button
          type="button"
          aria-pressed={locationFilter === ""}
          className={locationFilter === "" ? "btn btn-primary" : "btn btn-outline"}
          onClick={() => setLocationFilter("")}
        >
          Todos os Locais
        </button>

        <button
          type="button"
          aria-pressed={locationFilter === "LAB_ELETRONICA"}
          className={
            locationFilter === "LAB_ELETRONICA"
              ? "btn btn-primary"
              : "btn btn-outline"
          }
          onClick={() => setLocationFilter("LAB_ELETRONICA")}
        >
          Laboratório de Eletrônica
        </button>

        <button
          type="button"
          aria-pressed={locationFilter === "GEAD"}
          className={
            locationFilter === "GEAD" ? "btn btn-primary" : "btn btn-outline"
          }
          onClick={() => setLocationFilter("GEAD")}
        >
          GEAD
        </button>
      </nav>

      {/* Botão para Abertura de Solicitação */}
      {canRequest && (
        <div style={{ marginBottom: "1.5rem" }}>
          <button
            className="btn btn-primary"
            type="button"
            aria-expanded={showForm}
            onClick={() => setShowForm((prev) => !prev)}
          >
            {showForm ? "Fechar formulário" : "+ Nova Solicitação"}
          </button>
        </div>
      )}

      {/* Formulário com validação de saldo em tempo real (RF05) */}
      {showForm && canRequest && (
        <form
          className="form-card"
          onSubmit={handleSubmit}
          aria-label="Formulário de nova solicitação de equipamento"
          style={{ marginBottom: "2rem" }}
        >
          <h2 style={{ fontSize: "1.25rem", marginBottom: "1rem", color: "#1f2937" }}>
            Abertura de Pedido de Equipamento
          </h2>

          <div className="form-group">
            <label htmlFor="equipment_select">Equipamento desejado *</label>
            <select
              id="equipment_select"
              className="select"
              name="equipment_id"
              value={formData.equipment_id}
              onChange={handleChange}
              required
            >
              <option value="">Selecione um equipamento...</option>
              {equipments.map((equipment) => (
                <option
                  key={equipment.id}
                  value={equipment.id}
                  disabled={Number(equipment.quantity || 0) <= 0}
                >
                  {equipment.name} ({equipment.model}) —{" "}
                  {getLocationLabel(equipment.location)} | Saldo:{" "}
                  {equipment.quantity} unid.
                  {Number(equipment.quantity || 0) <= 0 ? " [SEM ESTOQUE]" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Destaque visual do saldo disponível */}
          {selectedEquipment && (
            <div
              role="status"
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "6px",
                marginBottom: "1rem",
                backgroundColor: isStockZero ? "#fee2e2" : "#f0fdf4",
                border: isStockZero ? "1px solid #ef4444" : "1px solid #86efac",
                color: isStockZero ? "#991b1b" : "#166534",
                fontSize: "0.9rem",
              }}
            >
              <strong>Status do Item:</strong>{" "}
              {getLocationLabel(selectedEquipment.location)} —{" "}
              {selectedEquipment.quantity > 0
                ? `${selectedEquipment.quantity} unidade(s) disponíveis para solicitação imediata.`
                : "ATENÇÃO: Equipamento sem estoque físico disponível no momento."}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="quantity_input">Quantidade requerida *</label>
            <input
              id="quantity_input"
              className="input"
              name="requested_quantity"
              type="number"
              min="1"
              max={selectedEquipment?.quantity || undefined}
              value={formData.requested_quantity}
              onChange={handleChange}
              aria-invalid={isStockInsufficient}
              aria-describedby={isStockInsufficient ? "stock_error_msg" : undefined}
              required
            />
            {isStockInsufficient && (
              <span
                id="stock_error_msg"
                style={{ color: "#dc2626", fontSize: "0.85rem", marginTop: "0.25rem", display: "block" }}
              >
                ⚠️ A quantidade solicitada excede o saldo físico em estoque ({selectedEquipment.quantity} un).
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="requester_area_display">Área vinculada ao usuário</label>
            <input
              id="requester_area_display"
              className="input"
              value={user?.area || "Não definida"}
              disabled
              aria-readonly="true"
            />
          </div>

          <div className="form-group">
            <label htmlFor="justification_input">Justificativa operacional *</label>
            <textarea
              id="justification_input"
              className="textarea"
              name="justification"
              placeholder="Descreva a finalidade técnica e o setor onde o equipamento será utilizado..."
              value={formData.justification}
              onChange={handleChange}
              rows={3}
              required
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="error-text"
              style={{
                padding: "0.5rem",
                borderRadius: "4px",
                marginBottom: "1rem",
                backgroundColor: "#fef2f2",
              }}
            >
              {formError}
            </div>
          )}

          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={submitting || isStockInsufficient || isStockZero}
            >
              {submitting ? "Gravando pedido..." : "Confirmar Solicitação"}
            </button>
            <button
              className="btn btn-outline"
              type="button"
              onClick={() => setShowForm(false)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {/* Estados de Carregamento e Erro */}
      {loading && (
        <div style={{ textAlign: "center", padding: "3rem" }}>
          <p className="empty-state" aria-live="polite">
            Carregando solicitações de equipamentos...
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: "1rem",
            backgroundColor: "#fef2f2",
            border: "1px solid #f87171",
            borderRadius: "6px",
            color: "#991b1b",
            marginBottom: "1.5rem",
          }}
        >
          <p><strong>Erro:</strong> {error}</p>
          <button
            type="button"
            className="btn btn-outline"
            style={{ marginTop: "0.75rem" }}
            onClick={fetchRequests}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Tabela de Solicitações */}
      {!loading && !error && requests.length === 0 && (
        <div className="section-card">
          <p className="empty-state">Nenhuma solicitação registrada no sistema.</p>
        </div>
      )}

      {!loading && !error && requests.length > 0 && (
        <>
          {filteredRequests.length === 0 ? (
            <div className="section-card">
              <p className="empty-state">
                Nenhuma solicitação encontrada para o filtro selecionado.
              </p>
            </div>
          ) : (
            <div
              className="table-wrapper table-wrapper-cards"
              role="region"
              aria-label="Tabela de solicitações de equipamentos"
              tabIndex="0"
            >
              <table className="table table-responsive-cards">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Equipamento</th>
                    <th scope="col">Local</th>
                    <th scope="col">Qtd.</th>
                    <th scope="col">Saldo Atual</th>
                    <th scope="col">Solicitante</th>
                    <th scope="col">Área</th>
                    <th scope="col">Justificativa</th>
                    <th scope="col">Status</th>
                    <th scope="col">Retirado em</th>
                    <th scope="col">Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredRequests.map((request) => {
                    const isOwner = request.requested_by_user_id === user?.id;
                    const isPending = request.status === "PENDENTE";
                    const isApproved = request.status === "APROVADA";
                    const currentQuantity = getEquipmentQuantityById(
                      request.equipment_id
                    );

                    return (
                      <tr key={request.id}>
                        <td data-label="ID" className="table-card-id"><strong>#{request.id}</strong></td>
                        <td data-label="Equipamento" className="table-card-title">{getEquipmentNameById(request.equipment_id)}</td>
                        <td data-label="Local">{getLocationLabel(request.location)}</td>
                        <td data-label="Qtd." className="table-num-cell">
                          {request.requested_quantity}
                        </td>
                        <td data-label="Saldo Atual" className="table-num-cell">
                          {currentQuantity !== null && currentQuantity !== undefined
                            ? currentQuantity
                            : "-"}
                        </td>
                        <td data-label="Solicitante">
                          {request.requested_by_user_name ||
                            `Usuário #${request.requested_by_user_id}`}
                        </td>
                        <td data-label="Área">{request.requested_area}</td>
                        <td data-label="Justificativa">{request.justification}</td>
                        <td data-label="Status">
                          <span className={getStatusBadgeClass(request.status)}>
                            {request.status}
                          </span>
                        </td>
                        <td data-label="Retirado em">{formatDateTime(request.withdrawn_at)}</td>

                        <td data-label="Ações" className="table-actions-cell">
                          <div
                            className="table-actions-group"
                            style={{
                              display: "flex",
                              gap: "0.4rem",
                              flexWrap: "wrap",
                            }}
                          >
                            {/* Trilha de auditoria (RF10) */}
                            <button
                              className="btn btn-outline"
                              type="button"
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.8rem" }}
                              aria-label={`Ver histórico de auditoria da solicitação #${request.id}`}
                              onClick={() => openAuditHistory(request.id)}
                            >
                              📋 Histórico
                            </button>

                            {/* Cancelamento pelo solicitante */}
                            {isOwner && isPending && (
                              <button
                                className="btn btn-danger"
                                type="button"
                                style={{ padding: "0.3rem 0.6rem", fontSize: "0.8rem" }}
                                onClick={() => handleCancel(request.id)}
                              >
                                Cancelar
                              </button>
                            )}

                            {/* Validação pelo Gestor (RF06) */}
                            {canManageEquipmentRequests && isPending && (
                              <>
                                <button
                                  className="btn btn-primary"
                                  type="button"
                                  style={{ padding: "0.3rem 0.6rem", fontSize: "0.8rem" }}
                                  onClick={() =>
                                    openValidationModal(request.id, "APROVADA")
                                  }
                                >
                                  Aprovar
                                </button>

                                <button
                                  className="btn btn-danger-solid"
                                  type="button"
                                  style={{ padding: "0.3rem 0.6rem", fontSize: "0.8rem" }}
                                  onClick={() =>
                                    openValidationModal(request.id, "REJEITADA")
                                  }
                                >
                                  Rejeitar
                                </button>
                              </>
                            )}

                            {/* Confirmação de Retirada Física (RF07) */}
                            {canManageEquipmentRequests && isApproved && (
                              <button
                                className="btn btn-primary"
                                type="button"
                                style={{
                                  padding: "0.3rem 0.6rem",
                                  fontSize: "0.8rem",
                                  backgroundColor: "#059669",
                                  borderColor: "#059669",
                                }}
                                onClick={() => handleWithdraw(request.id)}
                              >
                                Retirar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Modal Acessível de Validação pelo Gestor (RF06) */}
      {validationModal.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="validation_modal_title"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            className="section-card"
            style={{
              maxWidth: "500px",
              width: "100%",
              backgroundColor: "#ffffff",
              borderRadius: "8px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
            }}
          >
            <h2
              id="validation_modal_title"
              style={{
                fontSize: "1.25rem",
                fontWeight: "bold",
                marginBottom: "0.75rem",
                color:
                  validationModal.status === "APROVADA" ? "#15803d" : "#b91c1c",
              }}
            >
              {validationModal.status === "APROVADA"
                ? "Aprovar Solicitação de Equipamento"
                : "Rejeitar Solicitação de Equipamento"}
            </h2>

            <p style={{ fontSize: "0.9rem", color: "#4b5563", marginBottom: "1rem" }}>
              {validationModal.status === "APROVADA"
                ? "Aprovar esta solicitação altera seu status para APROVADA. Atenção: o estoque físico só será debitado na confirmação de retirada."
                : "Ao rejeitar, informe a justificativa técnica para ciência do solicitante e registro em auditoria."}
            </p>

            <form onSubmit={handleConfirmValidation}>
              <div className="form-group">
                <label htmlFor="modal_justification_input">
                  {validationModal.status === "REJEITADA"
                    ? "Motivo da Rejeição (obrigatório) *"
                    : "Observações do Gestor (opcional)"}
                </label>
                <textarea
                  id="modal_justification_input"
                  ref={justificationInputRef}
                  className="textarea"
                  rows={3}
                  placeholder={
                    validationModal.status === "REJEITADA"
                      ? "Ex.: Equipamento de bancada restrito ao laboratório interno..."
                      : "Ex.: Aprovado conforme cronograma..."
                  }
                  value={validationModal.justification}
                  onChange={(e) =>
                    setValidationModal((prev) => ({
                      ...prev,
                      justification: e.target.value,
                    }))
                  }
                  required={validationModal.status === "REJEITADA"}
                />
              </div>

              {validationModal.error && (
                <div role="alert" className="error-text" style={{ marginBottom: "1rem" }}>
                  {validationModal.error}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    setValidationModal((prev) => ({ ...prev, isOpen: false }))
                  }
                  disabled={validationModal.submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={
                    validationModal.status === "APROVADA"
                      ? "btn btn-primary"
                      : "btn btn-danger-solid"
                  }
                  disabled={validationModal.submitting}
                >
                  {validationModal.submitting
                    ? "Processando..."
                    : validationModal.status === "APROVADA"
                    ? "Confirmar Aprovação"
                    : "Confirmar Rejeição"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Acessível de Histórico de Auditoria (RF10) */}
      {auditModal.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit_modal_title"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            className="section-card"
            style={{
              maxWidth: "600px",
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              backgroundColor: "#ffffff",
              borderRadius: "8px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
              }}
            >
              <h2
                id="audit_modal_title"
                style={{ fontSize: "1.25rem", fontWeight: "bold", margin: 0 }}
              >
                Histórico de Auditoria — Pedido #{auditModal.requestId}
              </h2>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "0.2rem 0.5rem", fontSize: "0.85rem" }}
                onClick={() => setAuditModal((prev) => ({ ...prev, isOpen: false }))}
                aria-label="Fechar modal de auditoria"
              >
                ✕ Fechar
              </button>
            </div>

            {auditModal.loading && (
              <p className="empty-state" aria-live="polite">
                Carregando histórico de transições...
              </p>
            )}

            {auditModal.error && (
              <p role="alert" className="error-text">
                {auditModal.error}
              </p>
            )}

            {!auditModal.loading && !auditModal.error && auditModal.history.length === 0 && (
              <p className="empty-state">
                Nenhum registro de auditoria encontrado para este pedido.
              </p>
            )}

            {!auditModal.loading && !auditModal.error && auditModal.history.length > 0 && (
              <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {auditModal.history.map((record, idx) => (
                  <li
                    key={record.id || idx}
                    style={{
                      borderLeft: "3px solid #3b82f6",
                      paddingLeft: "1rem",
                      paddingBottom: "1.25rem",
                      position: "relative",
                      marginLeft: "0.5rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                      }}
                    >
                      <span
                        className={getStatusBadgeClass(record.new_status)}
                        style={{ fontSize: "0.75rem" }}
                      >
                        {record.old_status
                          ? `${record.old_status} ➔ ${record.new_status}`
                          : `Status inicial: ${record.new_status}`}
                      </span>
                      <time style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                        {formatDateTime(record.changed_at)}
                      </time>
                    </div>

                    <p
                      style={{
                        margin: "0.35rem 0 0 0",
                        fontSize: "0.9rem",
                        color: "#1f2937",
                      }}
                    >
                      <strong>Usuário responsável:</strong> ID #{record.changed_by_user_id}
                    </p>

                    {record.reason && (
                      <p
                        style={{
                          margin: "0.25rem 0 0 0",
                          fontSize: "0.85rem",
                          color: "#4b5563",
                          backgroundColor: "#f9fafb",
                          padding: "0.4rem 0.6rem",
                          borderRadius: "4px",
                        }}
                      >
                        <em>"{record.reason}"</em>
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}

            <div style={{ textAlign: "right", marginTop: "1rem" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAuditModal((prev) => ({ ...prev, isOpen: false }))}
              >
                Concluir Visualização
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

export default EquipmentRequests;
