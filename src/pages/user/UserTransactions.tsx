import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import { Phone, Wifi, Tv, GraduationCap, ArrowUpRight, ArrowDownLeft, Wallet, Receipt, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const getNetworkLogo = (network: string) => {
  const networkLower = network.toLowerCase();
  if (networkLower.includes('mtn')) return '/mtn.png';
  if (networkLower.includes('glo')) return '/glo.png';
  if (networkLower.includes('airtel')) return '/airtel.png';
  if (networkLower.includes('9mobile')) return '/9mobile.png';
  return null;
};

export default function UserTransactions() {
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    const fetchAllTransactions = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/user/auth");
        return;
      }

      try {
        setLoading(true);

        // Fetch all transaction types in parallel
        const [
          userTxns,
          airtimeTxns,
          dataTxns,
          transfersSent,
          transfersReceived,
          fundingTxns,
          electricityTxns,
          educationTxns,
        ] = await Promise.all([
          // User transactions (credit/debit)
          supabase
            .from('user_transactions')
            .select('*')
            .eq('user_id', session.user.id),

          // Airtime transactions
          supabase
            .from('airtime_transactions')
            .select('*')
            .eq('user_id', session.user.id),

          // Data transactions
          supabase
            .from('data_transactions')
            .select('*')
            .eq('user_id', session.user.id),

          // Transfers sent
          supabase
            .from('transfer_transactions')
            .select('*, recipient:profiles!transfer_transactions_recipient_id_fkey(full_name, email)')
            .eq('sender_id', session.user.id),

          // Transfers received
          supabase
            .from('transfer_transactions')
            .select('*, sender:profiles!transfer_transactions_sender_id_fkey(full_name, email)')
            .eq('recipient_id', session.user.id),

          // Funding transactions
          supabase
            .from('funding_transactions')
            .select('*')
            .eq('user_id', session.user.id),

          // Electricity transactions
          supabase
            .from('electricity_transactions')
            .select('*')
            .eq('user_id', session.user.id)
            .order('created_at', { ascending: false }),

          // Education transactions
          supabase
            .from('education_transactions')
            .select('*')
            .eq('user_id', session.user.id),
        ]);

        // Log errors for debugging
        if (userTxns.error) console.error('Error fetching user transactions:', userTxns.error);
        if (airtimeTxns.error) console.error('Error fetching airtime transactions:', airtimeTxns.error);
        if (dataTxns.error) console.error('Error fetching data transactions:', dataTxns.error);
        if (transfersSent.error) console.error('Error fetching transfers sent:', transfersSent.error);
        if (transfersReceived.error) console.error('Error fetching transfers received:', transfersReceived.error);
        if (fundingTxns.error) console.error('Error fetching funding transactions:', fundingTxns.error);
        if (electricityTxns.error) {
          console.error('Error fetching electricity transactions:', electricityTxns.error);
          console.error('Electricity transactions error details:', {
            message: electricityTxns.error.message,
            code: electricityTxns.error.code,
            details: electricityTxns.error.details,
            hint: electricityTxns.error.hint,
          });
        }
        if (educationTxns.error) console.error('Error fetching education transactions:', educationTxns.error);

        // Log counts for debugging
        console.log('Transaction counts:', {
          user: userTxns.data?.length || 0,
          airtime: airtimeTxns.data?.length || 0,
          data: dataTxns.data?.length || 0,
          transfersSent: transfersSent.data?.length || 0,
          transfersReceived: transfersReceived.data?.length || 0,
          funding: fundingTxns.data?.length || 0,
          electricity: electricityTxns.data?.length || 0,
          education: educationTxns.data?.length || 0,
        });

        // Debug electricity transactions specifically
        if (electricityTxns.data && electricityTxns.data.length > 0) {
          console.log('Sample electricity transactions:', electricityTxns.data.slice(0, 3).map(txn => ({
            id: txn.id,
            reference: txn.reference,
            status: txn.status,
            provider: txn.provider,
            vending_provider: txn.vending_provider,
            created_at: txn.created_at,
            hasToken: !!txn.token,
          })));
        } else {
          console.warn('No electricity transactions found for user:', session.user.id);
          // Try a direct query to see if transactions exist
          const { data: directCheck, error: directError } = await supabase
            .from('electricity_transactions')
            .select('id, reference, status, vending_provider, created_at')
            .eq('user_id', session.user.id)
            .limit(5);
          
          if (directError) {
            console.error('Direct query error:', directError);
          } else {
            console.log('Direct query result:', directCheck?.length || 0, 'transactions found');
            if (directCheck && directCheck.length > 0) {
              console.log('Direct query sample:', directCheck);
            }
          }
        }

        const purchaseRefs = new Set(
          [...(airtimeTxns.data || []), ...(dataTxns.data || [])]
            .map((txn) => txn.reference)
            .filter(Boolean),
        );

        const userMapped = (userTxns.data || []).flatMap((txn) => {
          const type = String(txn.transaction_type || '').toLowerCase();
          if (txn.reference && purchaseRefs.has(txn.reference)) return [];
          if (type === 'data_purchase' || /data purchase/i.test(String(txn.description || ''))) {
            const description = String(txn.description || '');
            const planName = description.replace(/^data purchase\s*(\([^)]*\))?\s*[-–—]?\s*/i, '').trim() || description;
            const networkMatch = `${planName} ${description}`.match(/\b(mtn|airtel|glo|9\s*mobile|9mobile)\b/i);
            return [{
              ...txn,
              txn_type: 'data',
              icon: 'wifi',
              network: networkMatch?.[1]?.toUpperCase() || '',
              plan_name: planName,
            }];
          }
          return [{ ...txn, txn_type: 'user', icon: 'wallet' }];
        });

        // Combine all transactions with type information
        const allTransactions = [
          ...userMapped,
          ...(airtimeTxns.data || []).map(txn => ({ ...txn, txn_type: 'airtime', icon: 'phone' })),
          ...(dataTxns.data || []).map(txn => ({ ...txn, txn_type: 'data', icon: 'wifi' })),
          ...(transfersSent.data || []).map(txn => ({ ...txn, txn_type: 'transfer_sent', icon: 'send' })),
          ...(transfersReceived.data || []).map(txn => ({ ...txn, txn_type: 'transfer_received', icon: 'receive' })),
          ...(fundingTxns.data || []).map(txn => ({ ...txn, txn_type: 'funding', icon: 'wallet' })),
          ...(electricityTxns.data || []).map(txn => ({ ...txn, txn_type: 'electricity', icon: 'electricity' })),
          ...(educationTxns.data || []).map(txn => ({ ...txn, txn_type: 'education', icon: 'education' })),
        ];

        // Sort by created_at descending
        allTransactions.sort((a, b) => 
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

        setTransactions(allTransactions);
        setError(null); // Clear any previous errors
      } catch (error: any) {
        console.error('Error fetching transactions:', error);
        setError(error?.message || 'Failed to load transactions. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchAllTransactions();
  }, [navigate]);

  const getTransactionIcon = (txn: any) => {
    switch (txn.icon) {
      case 'phone': return <Phone className="w-6 h-6 text-gray-900" />;
      case 'wifi': return <Wifi className="w-6 h-6 text-gray-900" />;
      case 'tv': return <Tv className="w-6 h-6 text-gray-900" />;
      case 'education': return <GraduationCap className="w-6 h-6 text-gray-900" />;
      case 'electricity': return <Zap className="w-6 h-6 text-gray-900" />;
      case 'send': return <ArrowUpRight className="w-6 h-6 text-gray-900" />;
      case 'receive': return <ArrowDownLeft className="w-6 h-6 text-gray-900" />;
      case 'wallet': return <Wallet className="w-6 h-6 text-gray-900" />;
      default: return <Receipt className="w-6 h-6 text-gray-900" />;
    }
  };

  const getTransactionTitle = (txn: any) => {
    if (txn.txn_type === 'transfer_sent') {
      return `Transfer to ${txn.recipient?.full_name || txn.recipient?.email || 'NetPay User'}`;
    }
    if (txn.txn_type === 'transfer_received') {
      return `Transfer from ${txn.sender?.full_name || txn.sender?.email || 'NetPay User'}`;
    }
    if (txn.txn_type === 'airtime') {
      return `${txn.network} Airtime - ${txn.phone_number}`;
    }
    if (txn.txn_type === 'data') {
      return `${txn.network} Data - ${txn.plan_name}`;
    }
    if (txn.txn_type === 'funding') {
      return `Wallet Funding - ${txn.account_name || 'Bank Transfer'}`;
    }
    if (txn.txn_type === 'electricity') {
      return `${txn.provider} Electricity - ${txn.meter_number}`;
    }
    if (txn.txn_type === 'education') {
      return `${txn.exam_type} ${txn.phone_number ? `- ${txn.phone_number}` : ''}`;
    }
    return txn.description || txn.transaction_type || 'Transaction';
  };

  const getTransactionStatus = (txn: any) => {
    const status = txn.status || 'completed';
    return {
      text: status.charAt(0).toUpperCase() + status.slice(1),
      color: status === 'completed' ? 'text-green-600' : 
             status === 'pending' ? 'text-orange-500' : 'text-red-600'
    };
  };

  const isCredit = (txn: any) => {
    return txn.txn_type === 'transfer_received' || 
           txn.txn_type === 'funding' ||
           txn.transaction_type?.includes('credit');
  };

  const totalCount = transactions.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTransactions = useMemo(
    () => transactions.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize),
    [transactions, safeCurrentPage, pageSize],
  );
  const pageStart = totalCount === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(safeCurrentPage * pageSize, totalCount);

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize]);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-white px-6 py-4 border-b border-gray-200">
        <h1 className="text-2xl font-bold text-gray-900 text-center">Transactions</h1>
      </div>

      {/* Transactions List */}
      <div className="px-4 pt-4 space-y-2">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
            <p className="text-red-800 text-sm">{error}</p>
          </div>
        )}
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-gray-500">Loading transactions...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-12">
            <Receipt className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No transactions yet</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 px-1 pb-2">
              <p className="text-sm text-gray-500">
                Showing {pageStart}-{pageEnd} of {totalCount}
              </p>
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  setPageSize(Number(value));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="w-[110px] h-8 bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 / page</SelectItem>
                  <SelectItem value="20">20 / page</SelectItem>
                  <SelectItem value="50">50 / page</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {paginatedTransactions.map((txn: any) => {
            const status = getTransactionStatus(txn);
            const credit = isCredit(txn);
            
            return (
              <button
                key={`${txn.txn_type}-${txn.id}`}
                onClick={() => navigate(`/user/transaction/${txn.txn_type}/${txn.id}`)}
                className="w-full bg-white rounded-2xl p-4 flex items-center gap-4 shadow-sm hover:shadow-md transition-all"
              >
                <div className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${
                  credit ? 'bg-green-100' : 'bg-orange-100'
                }`}>
                  {(txn.txn_type === 'airtime' || txn.txn_type === 'data') && txn.network && getNetworkLogo(txn.network) ? (
                    <img 
                      src={getNetworkLogo(txn.network)} 
                      alt={txn.network}
                      className="w-8 h-8 object-contain"
                    />
                  ) : (
                    getTransactionIcon(txn)
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 truncate">
                    {getTransactionTitle(txn)}
                  </p>
                  <p className="text-sm text-gray-500">
                    {new Date(txn.created_at).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </p>
                  {txn.reference && (
                    <p className="text-xs text-gray-400 font-mono mt-1">
                      {txn.reference}
                    </p>
                  )}
                </div>

                <div className="text-right flex-shrink-0">
                  <p className={`font-bold ${credit ? 'text-green-600' : 'text-gray-900'}`}>
                    {credit ? '+' : '-'}₦{Math.abs(Number(txn.amount)).toLocaleString()}
                  </p>
                  <p className={`text-sm ${status.color}`}>
                    {status.text}
                  </p>
                </div>
              </button>
            );
          })}

            {totalPages > 1 && (
              <div className="flex flex-col items-center gap-3 pt-4 pb-2">
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        onClick={(event) => {
                          event.preventDefault();
                          setCurrentPage((page) => Math.max(1, page - 1));
                        }}
                        className={safeCurrentPage <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                      />
                    </PaginationItem>
                    {Array.from({ length: totalPages }, (_, index) => index + 1)
                      .filter((page) => {
                        if (totalPages <= 5) return true;
                        return Math.abs(page - safeCurrentPage) <= 1 || page === 1 || page === totalPages;
                      })
                      .map((page, index, visiblePages) => {
                        const previousPage = visiblePages[index - 1];
                        const showEllipsis = previousPage != null && page - previousPage > 1;
                        return (
                          <span key={page} className="flex items-center">
                            {showEllipsis ? (
                              <PaginationItem>
                                <span className="px-2 text-muted-foreground">…</span>
                              </PaginationItem>
                            ) : null}
                            <PaginationItem>
                              <PaginationLink
                                href="#"
                                isActive={page === safeCurrentPage}
                                onClick={(event) => {
                                  event.preventDefault();
                                  setCurrentPage(page);
                                }}
                                className="cursor-pointer"
                              >
                                {page}
                              </PaginationLink>
                            </PaginationItem>
                          </span>
                        );
                      })}
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        onClick={(event) => {
                          event.preventDefault();
                          setCurrentPage((page) => Math.min(totalPages, page + 1));
                        }}
                        className={safeCurrentPage >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-gray-500"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                >
                  Page {safeCurrentPage} of {totalPages}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <BottomNav />
    </div>
  );
}
