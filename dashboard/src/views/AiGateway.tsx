// ZenPanel - AI Gateway: nhà cung cấp, kho model, playground, định tuyến & fallback, sub-agents, multi-account rotation
import type { TabId } from './ai-gateway/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Activity, Bot, Boxes, BrainCircuit, Building2, KeyRound, ListOrdered, MessageSquare, Play, Plus, Route, Sparkles, Zap } from 'lucide-react';
import { useFeedback } from '../components/feedback';
import { Button, ErrorBox, Notice, PageHeader, Spinner, Tabs } from '../components/ui';
import { put } from '../lib/api';
import { useApi } from '../lib/hooks';
import type { AiProvider } from '../lib/types';
import { ConnectTab } from './AiConnectTab';
import type { AiModel, SubAgent, GatewaySettings, GatewayApiKeyView } from './ai-gateway/shared';
import { ProvidersTab } from './ai-gateway/ProvidersTab';
import { ModelsTab } from './ai-gateway/ModelsTab';
import { PlaygroundTab } from './ai-gateway/PlaygroundTab';
import { RoutingTab } from './ai-gateway/RoutingTab';
import { SubAgentsTab } from './ai-gateway/SubAgentsTab';
import { CompanyTab } from './ai-gateway/CompanyTab';
import { ActivityTab } from './ai-gateway/ActivityTab';
import { ApiKeysTab } from './ai-gateway/ApiKeysTab';
import { OverviewTab } from './ai-gateway/OverviewTab';
import { NineRouterTab } from './ai-gateway/NineRouterTab';


export default function AiGateway() {
  const providers = useApi<AiProvider[]>('/api/ai/providers');
  const gatewayApi = useApi<GatewaySettings>('/api/ai/gateway');
  const keysApi = useApi<GatewayApiKeyView[]>('/api/ai/gateway/keys');
  const allModels = useApi<AiModel[]>('/api/ai/models');
  const subagents = useApi<SubAgent[]>('/api/ai/subagents');
  const [tab, setTab] = useState<TabId>('overview');
  const [tryModel, setTryModel] = useState('');
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const { run } = useFeedback();

  const saveGateway = async (patch: Partial<GatewaySettings>, msg: string) => {
    const next = await run(() => put<GatewaySettings>('/api/ai/gateway', patch), msg);
    if (next) gatewayApi.setData(next);
  };

  const setProviders = (list: AiProvider[]) => {
    providers.setData(list);
    void allModels.reload();
  };

  if (providers.error) return <ErrorBox message={providers.error} onRetry={providers.reload} />;
  if (!providers.data || !gatewayApi.data) return <Spinner />;
  const gateway = gatewayApi.data;
  const connected = providers.data.some((p) => p.configured);

  return (
    <>
      <PageHeader
        title="AI Gateway"
        description="ZenPanel AI Gateway: 1 endpoint chuẩn OpenAI, Anthropic & Ollama cho mọi model — combo fallback, xoay vòng key, giới hạn theo key"
        icon={Sparkles}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={Plus}
              onClick={() => {
                setTab('apikeys');
                setCreateKeyModalOpen(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md shadow-indigo-900/40"
            >
              + Cấp API Key mới
            </Button>
            <Link to="/integrations">
              <Button icon={BrainCircuit} variant="soft" size="sm">API & MCP</Button>
            </Link>
            <Link to="/apps">
              <Button icon={Play} variant="ghost" size="sm">Cài AI Agent (App Store)</Button>
            </Link>
          </div>
        }
      />
      {!connected && (
        <div className="mb-4">
          <Notice icon={KeyRound}>
            Bắt đầu bằng cách kết nối API key ở tab <b>Nhà cung cấp</b>, rồi tạo <b>API Keys</b> để phân bổ cho các ứng dụng ngoài hoặc tạo <b>Sub-Agents</b> chuyên biệt.
          </Notice>
        </div>
      )}
      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Tổng quan', icon: Route },
            { id: 'connect', label: '🔌 Combo & Kết nối', icon: Zap, count: gateway.combos?.length },
            { id: 'ninerouter', label: '⚡ Presets Kết Nối IDE', icon: Zap },
            { id: 'apikeys', label: '🔑 Cấp phát API Keys', icon: KeyRound, count: keysApi.data?.length },
            { id: 'company', label: '🏢 AI Company (Sếp & Công nhân)', icon: Building2 },
            { id: 'subagents', label: 'Sub AI Agents', icon: Bot, count: subagents.data?.length },
            { id: 'providers', label: 'Nhà cung cấp & Keys', icon: KeyRound, count: providers.data.filter((p) => p.configured).length },
            { id: 'models', label: 'Models', icon: Boxes, count: allModels.data?.length },
            { id: 'playground', label: 'Playground', icon: MessageSquare },
            { id: 'routing', label: 'Định tuyến', icon: ListOrdered },
            { id: 'activity', label: 'Nhật ký & Logs', icon: Activity },
          ]}
        />
      </div>
      {tab === 'overview' && (
        <OverviewTab
          gateway={gateway}
          saveGateway={saveGateway}
          providers={providers.data}
          models={allModels.data ?? []}
          keys={keysApi.data ?? []}
          onOpenCreateKey={() => {
            setTab('apikeys');
            setCreateKeyModalOpen(true);
          }}
          onSwitchToKeysTab={() => setTab('apikeys')}
          onSwitchTab={setTab}
        />
      )}
      {tab === 'connect' && (
        <ConnectTab
          combos={gateway.combos ?? []}
          onSaveCombos={(combos) => saveGateway({ combos }, 'Đã lưu combo')}
          models={allModels.data ?? []}
          keys={keysApi.data ?? []}
          onKeysChanged={() => void keysApi.reload()}
        />
      )}
      {tab === 'ninerouter' && (
        <NineRouterTab
          gateway={gateway}
          saveGateway={saveGateway}
          keys={keysApi.data ?? []}
          providers={providers.data}
          models={allModels.data ?? []}
          onSwitchToProviders={() => setTab('providers')}
        />
      )}
      {tab === 'apikeys' && (
        <ApiKeysTab
          keys={keysApi.data ?? []}
          reloadKeys={keysApi.reload}
          createModalOpen={createKeyModalOpen}
          setCreateModalOpen={setCreateKeyModalOpen}
          defaultKey={gateway.apiKey}
        />
      )}
      {tab === 'company' && <CompanyTab models={allModels.data ?? []} providers={providers.data} />}
      {tab === 'subagents' && (
        <SubAgentsTab
          models={allModels.data ?? []}
          onTry={(m) => {
            setTryModel(m);
            setTab('playground');
          }}
        />
      )}
      {tab === 'providers' && (
        <ProvidersTab
          providers={providers.data}
          setProviders={setProviders}
          gateway={gateway}
          onGoOverview={() => setTab('overview')}
        />
      )}
      {tab === 'models' && (
        <ModelsTab
          gateway={gateway}
          saveGateway={saveGateway}
          onTry={(m) => {
            setTryModel(m);
            setTab('playground');
          }}
        />
      )}
      {tab === 'playground' && <PlaygroundTab initialModel={tryModel || gateway.defaultModel || ''} models={allModels.data ?? []} />}
      {tab === 'routing' && <RoutingTab gateway={gateway} saveGateway={saveGateway} models={allModels.data ?? []} />}
      {tab === 'activity' && <ActivityTab />}
    </>
  );
}
