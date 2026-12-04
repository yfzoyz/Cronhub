import CleanupDialog from "../../components/CleanupDialog";

type Props = {
  open: boolean;
  /** 当前生效的自动清理保留期（天） */
  retentionDays: number;
  onClose: () => void;
  /** 保留期保存成功后同步父组件 */
  onRetentionChanged: (days: number) => void;
  /** 立即清理成功后父组件刷新列表 */
  onCleaned: () => void;
};

/** 心跳清理：共享 CleanupDialog 的薄封装（心跳没有失败/成功清理范围之分）。 */
export default function MonitorsCleanupDialog(props: Props) {
  return (
    <CleanupDialog
      {...props}
      title="清理心跳记录"
      retentionUrl="/api/monitors/retention"
      cleanupUrl="/api/monitors/cleanup"
      autoDescription="超过保留期的心跳由调度器在每轮探测后自动删除。"
      cleanedToast={deleted => `已清理 ${deleted} 条心跳`}
      immediateDescription={cutoff => (
        <>
          将删除 <span className="font-medium text-fg tnum">{cutoff}</span>{" "}
          之前全部监控的心跳，删除后无法恢复。
        </>
      )}
    />
  );
}
