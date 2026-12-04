import { Fragment, useEffect, useMemo, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../contexts/AuthContext";

const LOCATION_LABELS = {
  LAB_ELETRONICA: "Laboratório de Eletrônica",
  GEAD: "GEAD",
};

function MaintenanceRequests() {
  const { token, user } = useAuth();

  const [requests, setRequests] = useState([]);
  const [equipments, setEquipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [locationFilter, setLocationFilter] = useState(
    user?.role === "GESTOR_GEAD" ? "GEAD" : ""
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showTechnicalFormId, setShowTechnicalFormId] = useState(null);
  const [rejectModal, setRejectModal] = useState({
    isOpen: false,
    request: null,
    submitting: false,
  });

  const [formError, setFormError] = useState("");
  const [technicalError, setTechnicalError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [createData, setCreateData] = useState({
    equipment_id: "",
    equipment_name: "",
    location: user?.role === "GESTOR_GEAD" ? "GEAD" : "LAB_ELETRONICA",
    symptom_description: "",
    sap_order: "",
  });

  const [technicalData, setTechnicalData] = useState({
    diagnosis: "",
    repair_status: "",
    cost_avoidance: "",
    status: "",
  });

  const requesterRoles = [
    "ITF",
    "GESTOR_GEAD",
    "GERENTE",
    "COORDENADOR",
    "SUPERVISOR",
    "TECNICO",
    "OPERADOR",
  ];

  const canCreate = requesterRoles.includes(user?.role);
  const isITF = user?.role === "ITF";
  const isGestorGead = user?.role === "GESTOR_GEAD";

  function canManageRequest(request) {
    if (isITF) return true;
    if (isGestorGead && request.location === "GEAD") return true;
    return false;
  }

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && rejectModal.isOpen && !rejectModal.submitting) {
        setRejectModal({ isOpen: false, request: null, submitting: false });
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [rejectModal.isOpen, rejectModal.submitting]);

  async function handleConfirmReject() {
    if (!rejectModal.request) return;
    try {
      setRejectModal((prev) => ({ ...prev, submitting: true }));
      await handleValidate(rejectModal.request.id, "REJEITADA");
      setRejectModal({ isOpen: false, request: null, submitting: false });
    } finally {
      setRejectModal((prev) => ({ ...prev, submitting: false }));
    }
  }

  async function fetchRequests() {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("/maintenance-requests/", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setRequests(response.data);
    } catch (err) {
      console.error("Erro ao buscar solicitações de manutenção:", err);
      setError("Não foi possível carregar as solicitações de manutenção.");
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
      setEquipments(response.data || []);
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
    if (isGestorGead) {
      setLocationFilter("GEAD");
      setCreateData((prev) => ({ ...prev, location: "GEAD" }));
    }
  }, [isGestorGead]);

  const filteredRequests = useMemo(() => {
    if (!locationFilter) return requests;
    return requests.filter(
      (req) => (req.location || "LAB_ELETRONICA") === locationFilter
    );
  }, [requests, locationFilter]);

  function handleCreateChange(event) {
    const { name, value } = event.target;

    if (name === "equipment_id") {
      const selected = equipments.find((eq) => eq.id === Number(value));
      setCreateData((prev) => ({
        ...prev,
        equipment_id: value,
        equipment_name: selected ? selected.name : prev.equipment_name,
        location: selected ? selected.location : prev.location,
      }));
      return;
    }

    setCreateData((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  function handleTechnicalChange(event) {
    const { name, value } = event.target;

    setTechnicalData((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!createData.equipment_id && !createData.equipment_name.trim()) {
      setFormError("Selecione um equipamento do inventário ou informe o nome.");
      return;
    }

    if (!createData.sap_order.trim()) {
      setFormError("A ordem SAP é obrigatória para abrir uma solicitação.");
      return;
    }

    try {
      setSubmitting(true);

      const payload = {
        equipment_id: createData.equipment_id ? Number(createData.equipment_id) : null,
        equipment_name: createData.equipment_name.trim() || null,
        location: createData.location || "LAB_ELETRONICA",
        symptom_description: createData.symptom_description,
        sap_order: createData.sap_order.trim(),
      };

      await api.post("/maintenance-requests/", payload, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setCreateData({
        equipment_id: "",
        equipment_name: "",
        location: isGestorGead ? "GEAD" : "LAB_ELETRONICA",
        symptom_description: "",
        sap_order: "",
      });

      setShowCreateForm(false);
      await fetchRequests();
    } catch (err) {
      console.error("Erro ao criar solicitação de manutenção:", err);
      setFormError(
        err?.response?.data?.detail ||
          "Não foi possível criar a solicitação de manutenção."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(requestId) {
    setActionError("");
    try {
      await api.patch(
        `/maintenance-requests/${requestId}/cancel`,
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
      setActionError(
        err?.response?.data?.detail ||
          "Não foi possível cancelar a solicitação."
      );
    }
  }

  async function handleValidate(requestId, status) {
    setActionError("");
    try {
      await api.patch(
        `/maintenance-requests/${requestId}/validate`,
        { status },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await fetchRequests();
    } catch (err) {
      console.error("Erro ao validar solicitação:", err);
      setActionError(
        err?.response?.data?.detail ||
          "Não foi possível validar a solicitação."
      );
    }
  }

  async function handleTechnicalSubmit(event, requestId) {
    event.preventDefault();
    setTechnicalError("");

    let parsedCost = null;
    if (technicalData.cost_avoidance !== "") {
      const normalized = String(technicalData.cost_avoidance).trim().replace(",", ".");
      parsedCost = Number(normalized);
      if (Number.isNaN(parsedCost) || parsedCost < 0) {
        setTechnicalError(
          "Informe um valor numérico maior ou igual a zero para Cost Avoidance."
        );
        return;
      }
    }

    try {
      const payload = {
        diagnosis: technicalData.diagnosis || null,
        repair_status: technicalData.repair_status || null,
        cost_avoidance: parsedCost,
        status: technicalData.status || null,
      };

      await api.patch(
        `/maintenance-requests/${requestId}/technical-update`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setTechnicalData({
        diagnosis: "",
        repair_status: "",
        cost_avoidance: "",
        status: "",
      });

      setShowTechnicalFormId(null);
      await fetchRequests();
    } catch (err) {
      console.error("Erro ao atualizar tecnicamente:", err);
      setTechnicalError(
        err?.response?.data?.detail ||
          "Não foi possível atualizar a solicitação."
      );
    }
  }

  function getStatusBadgeClass(status) {
    switch (status) {
      case "VALIDADA":
        return "badge badge-primary";
      case "MANUTENCAO_INICIADA":
        return "badge badge-secondary";
      case "FINALIZADA":
      case "CONCLUIDA":
        return "badge badge-success";
      case "CANCELADA":
        return "badge badge-secondary";
      case "REJEITADA":
        return "badge badge-danger";
      default:
        return "badge badge-accent";
    }
  }

  return (
    <Layout>
      <h1 className="page-title">Solicitações de Manutenção</h1>
      <p className="page-subtitle">
        Acompanhe e gerencie as solicitações de manutenção corretiva do Laboratório de Eletrônica e do GEAD.
      </p>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        {canCreate && (
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? "Fechar formulário" : "Nova solicitação"}
          </button>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label htmlFor="maint-location-filter" style={{ fontSize: "0.875rem", fontWeight: 600 }}>
            Local:
          </label>
          <select
            id="maint-location-filter"
            className="select"
            value={locationFilter}
            disabled={isGestorGead}
            onChange={(e) => setLocationFilter(e.target.value)}
            style={{ width: "auto", minWidth: "210px" }}
          >
            {!isGestorGead && <option value="">Todos os locais</option>}
            <option value="LAB_ELETRONICA">Laboratório de Eletrônica</option>
            <option value="GEAD">GEAD</option>
          </select>
        </div>
      </div>

      {actionError && <p className="error-text">{actionError}</p>}

      {showCreateForm && canCreate && (
        <form className="form-card" onSubmit={handleCreateSubmit}>
          <div className="form-group">
            <label htmlFor="maint-equipment-select">Equipamento do inventário (opcional)</label>
            <select
              id="maint-equipment-select"
              className="select"
              name="equipment_id"
              value={createData.equipment_id}
              onChange={handleCreateChange}
            >
              <option value="">Informar equipamento manualmente</option>
              {equipments.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name} ({LOCATION_LABELS[eq.location] || eq.location})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="maint-equipment-name">Nome do equipamento</label>
            <input
              id="maint-equipment-name"
              className="input"
              name="equipment_name"
              value={createData.equipment_name}
              onChange={handleCreateChange}
              placeholder="Ex.: Fonte Sitop Power 5 ou Bomba Centrífuga KSB"
            />
          </div>

          <div className="form-group">
            <label htmlFor="maint-location">Local do equipamento</label>
            <select
              id="maint-location"
              className="select"
              name="location"
              value={createData.location}
              disabled={Boolean(createData.equipment_id) || isGestorGead}
              onChange={handleCreateChange}
            >
              <option value="LAB_ELETRONICA">Laboratório de Eletrônica</option>
              <option value="GEAD">GEAD</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="maint-symptom">Sintoma</label>
            <textarea
              id="maint-symptom"
              className="textarea"
              name="symptom_description"
              value={createData.symptom_description}
              onChange={handleCreateChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="maint-sap-order">Ordem SAP</label>
            <input
              id="maint-sap-order"
              className="input"
              name="sap_order"
              value={createData.sap_order}
              onChange={handleCreateChange}
              required
            />
          </div>

          {formError && <p className="error-text">{formError}</p>}

          <div>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={submitting}
            >
              {submitting ? "Enviando..." : "Enviar solicitação"}
            </button>
          </div>
        </form>
      )}

      {loading && <p className="empty-state">Carregando solicitações...</p>}
      {error && <p className="error-text">{error}</p>}

      {!loading && !error && filteredRequests.length === 0 && (
        <div className="section-card">
          <p className="empty-state">Nenhuma solicitação encontrada.</p>
        </div>
      )}

      {!loading && !error && filteredRequests.length > 0 && (
        <div className="table-wrapper table-wrapper-cards">
          <table className="table table-responsive-cards">
            <thead>
              <tr>
                <th>ID</th>
                <th>Equipamento</th>
                <th>Local</th>
                <th>Solicitante</th>
                <th>Sintoma</th>
                <th>Ordem SAP</th>
                <th>Status</th>
                <th>Diagnóstico</th>
                <th>Reparo</th>
                <th>Cost avoidance</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {filteredRequests.map((request) => {
                const isOwner = request.requested_by_user === user?.id;
                const isPending =
                  request.status === "AGUARDANDO_VALIDACAO_ITF";
                const canManage = canManageRequest(request);

                const canTechnicalUpdate =
                  canManage &&
                  ["VALIDADA", "MANUTENCAO_INICIADA"].includes(
                    request.status
                  );

                return (
                  <Fragment key={request.id}>
                    <tr>
                      <td data-label="ID" className="table-card-id">#{request.id}</td>
                      <td data-label="Equipamento" className="table-card-title">{request.equipment_name}</td>
                      <td data-label="Local">
                        <span className="badge badge-secondary">
                          {LOCATION_LABELS[request.location] ||
                            request.location ||
                            "Laboratório de Eletrônica"}
                        </span>
                      </td>
                      <td data-label="Solicitante">
                        {request.requested_by_user_name ||
                          `Usuário #${request.requested_by_user}`}
                      </td>
                      <td data-label="Sintoma">{request.symptom_description}</td>
                      <td data-label="Ordem SAP">{request.sap_order}</td>
                      <td data-label="Status">
                        <span className={getStatusBadgeClass(request.status)}>
                          {request.status}
                        </span>
                      </td>
                      <td data-label="Diagnóstico">{request.diagnosis || "-"}</td>
                      <td data-label="Reparo">{request.repair_status || "-"}</td>
                      <td data-label="Cost avoidance">
                        {request.cost_avoidance !== null &&
                        request.cost_avoidance !== undefined
                          ? `R$ ${Number(request.cost_avoidance).toFixed(2)}`
                          : "-"}
                      </td>
                      <td data-label="Ações" className="table-actions-cell">
                        <div
                          className="table-actions-group"
                          style={{
                            display: "flex",
                            gap: "0.5rem",
                            flexWrap: "wrap",
                          }}
                        >
                          {isOwner && isPending && (
                            <button
                              className="btn btn-danger"
                              type="button"
                              onClick={() => handleCancel(request.id)}
                            >
                              Cancelar
                            </button>
                          )}

                          {canManage && isPending && (
                            <>
                              <button
                                className="btn btn-primary"
                                type="button"
                                onClick={() =>
                                  handleValidate(request.id, "VALIDADA")
                                }
                              >
                                Validar
                              </button>

                              <button
                                className="btn btn-danger-solid"
                                type="button"
                                onClick={() =>
                                  setRejectModal({
                                    isOpen: true,
                                    request,
                                    submitting: false,
                                  })
                                }
                              >
                                Rejeitar
                              </button>
                            </>
                          )}

                          {canTechnicalUpdate && (
                            <button
                              className="btn btn-outline"
                              type="button"
                              onClick={() => {
                                setTechnicalError("");
                                setShowTechnicalFormId((prev) =>
                                  prev === request.id ? null : request.id
                                );
                              }}
                            >
                              Atualização técnica
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {showTechnicalFormId === request.id && canManage && (
                      <tr className="table-expanded-row">
                        <td colSpan="11" style={{ background: "#fafafa" }}>
                          <form
                            className="form-card"
                            style={{ margin: "1rem" }}
                            onSubmit={(event) =>
                              handleTechnicalSubmit(event, request.id)
                            }
                          >
                            <div className="form-group">
                              <label>Diagnóstico</label>
                              <textarea
                                className="textarea"
                                name="diagnosis"
                                value={technicalData.diagnosis}
                                onChange={handleTechnicalChange}
                              />
                            </div>

                            <div className="form-group">
                              <label>Status do reparo</label>
                              <input
                                className="input"
                                name="repair_status"
                                value={technicalData.repair_status}
                                onChange={handleTechnicalChange}
                              />
                            </div>

                            <div className="form-group">
                              <label>Cost avoidance (R$)</label>
                              <input
                                className="input"
                                type="text"
                                inputMode="decimal"
                                name="cost_avoidance"
                                placeholder="Ex.: 450.00"
                                value={technicalData.cost_avoidance}
                                onChange={handleTechnicalChange}
                              />
                            </div>

                            <div className="form-group">
                              <label>Novo status</label>
                              <select
                                className="select"
                                name="status"
                                value={technicalData.status}
                                onChange={handleTechnicalChange}
                              >
                                <option value="">Selecione</option>
                                <option value="VALIDADA">VALIDADA</option>
                                <option value="MANUTENCAO_INICIADA">
                                  MANUTENCAO_INICIADA
                                </option>
                                <option value="FINALIZADA">FINALIZADA</option>
                                <option value="CONCLUIDA">CONCLUIDA</option>
                              </select>
                            </div>

                            {technicalError && (
                              <p className="error-text">{technicalError}</p>
                            )}

                            <div style={{ display: "flex", gap: "0.75rem" }}>
                              <button className="btn btn-primary" type="submit">
                                Salvar atualização
                              </button>

                              <button
                                className="btn btn-outline"
                                type="button"
                                onClick={() => setShowTechnicalFormId(null)}
                              >
                                Fechar
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rejectModal.isOpen && rejectModal.request && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject_maintenance_modal_title"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(2px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1600,
            padding: "1rem",
          }}
          onClick={() => {
            if (!rejectModal.submitting) {
              setRejectModal({ isOpen: false, request: null, submitting: false });
            }
          }}
        >
          <div
            className="section-card"
            style={{
              maxWidth: "460px",
              width: "100%",
              backgroundColor: "#ffffff",
              boxShadow: "0 20px 35px rgba(15, 23, 42, 0.22)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="reject_maintenance_modal_title"
              style={{
                fontSize: "1.2rem",
                fontWeight: 700,
                color: "#b91c1c",
                marginBottom: "0.6rem",
              }}
            >
              Confirmar Rejeição da Manutenção
            </h2>

            <p style={{ color: "#475569", marginBottom: "0.75rem", fontSize: "0.95rem" }}>
              Tem certeza que deseja rejeitar a solicitação{" "}
              <strong>#{rejectModal.request.id}</strong> ({rejectModal.request.equipment_name}
              {rejectModal.request.sap_order ? ` · SAP ${rejectModal.request.sap_order}` : ""})?
            </p>

            <p style={{ color: "#64748b", marginBottom: "1.25rem", fontSize: "0.875rem" }}>
              Esta ação encerrará a solicitação com status <strong>REJEITADA</strong> e não poderá ser desfeita.
            </p>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={rejectModal.submitting}
                onClick={() =>
                  setRejectModal({ isOpen: false, request: null, submitting: false })
                }
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger-solid"
                disabled={rejectModal.submitting}
                onClick={handleConfirmReject}
              >
                {rejectModal.submitting ? "Rejeitando..." : "Confirmar Rejeição"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

export default MaintenanceRequests;
